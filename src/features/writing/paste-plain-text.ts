import { Fragment, type Mark, Slice } from "@tiptap/pm/model";
import { type Command, Plugin, TextSelection } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";

import { newId } from "../../core/new-id";
import { pastedElementText, pastedLines } from "../../core/pasted-text";
import { splitElement } from "../../core/split-element";
import { AFTER_COMPOSING_MS } from "./composition";
import { elementValues, toEditorAttributes } from "./conversion";
import { elementNodes } from "./elements-in-document";
import { joinLines } from "./join-lines";
import { ownStep } from "./own-step";

/** The formatting that typing would have at the cursor or over the selection. */
export function marksForTyping({
  storedMarks,
  selection: { empty, $from, $to },
}: Parameters<Command>[0]): readonly Mark[] {
  return storedMarks ?? (empty ? $from.marks() : $from.marksAcross($to)) ?? [];
}

/**
 * Puts text in place of the selection. The first line joins the element there,
 * and each later line becomes a new element of the same type.
 */
export function insertPlainText(text: string): Command {
  return ownStep((state, dispatch) => {
    const lines = pastedLines(text);
    if (lines.length === 0) return false;

    const marks = marksForTyping(state);
    const { from, to } = state.selection;
    const tr = joinLines(state.tr, from, to);
    const [element] = elementNodes(tr.doc, from, from);
    if (!element) return false;

    const { node, position } = element;
    const values = elementValues(node);
    const hasTextBefore = from > position + 1;
    const hasTextAfter = from < position + 1 + node.content.size;
    const texts = lines.flatMap((line, index) => {
      const isWholeElement =
        !(index === 0 && hasTextBefore) &&
        !(index === lines.length - 1 && hasTextAfter);
      const text = isWholeElement ? pastedElementText(values.type, line) : line;
      // A Parenthetical keeps nothing of a line with only parentheses.
      return text ? [text] : [];
    });
    if (texts.length === 0) return false;

    const nodes = texts.map((text, index) => {
      const [, added] = splitElement(values, "middle", newId());
      return node.type.create(
        index === 0 ? node.attrs : toEditorAttributes(added),
        state.schema.text(text, marks),
      );
    });

    // Open at both ends: the text around the cursor joins the first and the last.
    const slice = new Slice(Fragment.from(nodes), 1, 1);
    tr.step(new ReplaceStep(from, from, slice));
    tr.setSelection(TextSelection.create(tr.doc, from + slice.size));
    dispatch?.(tr.scrollIntoView());
    return true;
  });
}

/** Safari and some apps describe a copied link only as an address. */
function plainText(data: DataTransfer | null): string {
  return data?.getData("text/plain") || data?.getData("text/uri-list") || "";
}

/**
 * Pastes only the plain text of the clipboard, and turns off dropping. The
 * editor never reads HTML from outside, so no foreign styling can come in.
 */
export function pastePlainText(): Plugin {
  // A change during a composition could lose its letters, so a paste waits for
  // the end of the word, in the line where the writer asked for it.
  let waiting: { texts: string[]; elementId: unknown } | undefined;

  const isWaitingLine = (view: EditorView) => {
    const { empty, $head } = view.state.selection;
    return empty && $head.parent.attrs.id === waiting?.elementId;
  };

  // Asks again and again, because a composition can end without an event. Then
  // it waits once more, until the editor has read the last letters.
  const pasteAfterWord = (view: EditorView, wasComposing = true) => {
    setTimeout(() => {
      if (view.isDestroyed || !waiting) return;
      if (view.composing || wasComposing) {
        pasteAfterWord(view, view.composing);
        return;
      }
      const texts = isWaitingLine(view) ? waiting.texts : [];
      waiting = undefined;
      for (const text of texts) {
        insertPlainText(text)(view.state, view.dispatch, view);
      }
    }, AFTER_COMPOSING_MS);
  };

  return new Plugin({
    props: {
      handleDOMEvents: {
        paste(view, event) {
          event.preventDefault();
          const text = plainText(event.clipboardData);
          if (waiting) {
            waiting.texts.push(text);
          } else if (view.composing) {
            const { $head } = view.state.selection;
            waiting = { texts: [text], elementId: $head.parent.attrs.id };
            pasteAfterWord(view);
          } else {
            insertPlainText(text)(view.state, view.dispatch, view);
          }
          return true;
        },
        dragover(_view, event) {
          event.preventDefault();
          // The pointer shows that nothing can be dropped here.
          if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
          return true;
        },
        drop(_view, event) {
          event.preventDefault();
          return true;
        },
      },
    },
  });
}
