import { Fragment, type Mark, Slice } from "@tiptap/pm/model";
import { type Command, Plugin, TextSelection } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";

import { newId } from "../../core/new-id";
import { pastedElementText, pastedLines } from "../../core/pasted-text";
import { splitElement } from "../../core/split-element";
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
    const nodes = lines.map((line, index) => {
      const isWholeElement =
        !(index === 0 && hasTextBefore) &&
        !(index === lines.length - 1 && hasTextAfter);
      const content = isWholeElement
        ? pastedElementText(values.type, line)
        : line;
      const [, added] = splitElement(values, "middle", newId());
      return node.type.create(
        index === 0 ? node.attrs : toEditorAttributes(added),
        content ? state.schema.text(content, marks) : null,
      );
    });

    // Open at both ends: the text around the cursor joins the first and the last.
    const slice = new Slice(Fragment.from(nodes), 1, 1);
    // Parentheses alone leave nothing to paste into a Parenthetical.
    if (slice.size === 0 && state.selection.empty) return false;
    tr.step(new ReplaceStep(from, from, slice));
    tr.setSelection(TextSelection.create(tr.doc, from + slice.size));
    dispatch?.(tr.scrollIntoView());
    return true;
  });
}

/**
 * Pastes only the plain text of the clipboard, and turns off dropping. The
 * editor never reads HTML from outside, so no foreign styling can come in.
 */
export function pastePlainText(): Plugin {
  return new Plugin({
    props: {
      handleDOMEvents: {
        paste(view, event) {
          event.preventDefault();
          // A change now could lose the letters that are being composed.
          if (view.composing) return true;
          const text = event.clipboardData?.getData("text/plain") ?? "";
          insertPlainText(text)(view.state, view.dispatch, view);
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
