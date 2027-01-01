import { Fragment, type Mark, Slice } from "@tiptap/pm/model";
import {
  type Command,
  Plugin,
  PluginKey,
  TextSelection,
} from "@tiptap/pm/state";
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
 * Puts text in place of the selection, or in another place, where the cursor
 * does not follow it. The first line joins the element there, and each later
 * line becomes a new element of the same type.
 */
export function insertPlainText(text: string, place?: number): Command {
  return ownStep((state, dispatch) => {
    const lines = pastedLines(text);
    if (lines.length === 0) return false;

    const { selection } = state;
    const isAtCursor =
      place === undefined || (selection.empty && selection.head === place);
    const marks = isAtCursor
      ? marksForTyping(state)
      : state.doc.resolve(place).marks();
    const from = isAtCursor ? selection.from : place;
    const tr = isAtCursor ? joinLines(state.tr, from, selection.to) : state.tr;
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
    if (isAtCursor) {
      tr.setSelection(TextSelection.create(tr.doc, from + slice.size));
      tr.scrollIntoView();
    }
    dispatch?.(tr.setMeta("uiEvent", "paste"));
    return true;
  });
}

/** Where a paste waits for the end of a composition, or null. */
const placeKey = new PluginKey<number | null>("waitingPaste");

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
  // the end of the word.
  let waiting: string[] = [];

  // Asks again and again, because a composition can end without an event. Then
  // it waits once more, until the editor has read the last letters.
  const pasteAfterWord = (view: EditorView, wasComposing = true) => {
    setTimeout(() => {
      if (view.isDestroyed) return;
      if (view.composing || wasComposing) {
        pasteAfterWord(view, view.composing);
        return;
      }
      for (const text of waiting) {
        const place = placeKey.getState(view.state);
        if (place == null) break;
        insertPlainText(text, place)(view.state, view.dispatch, view);
      }
      waiting = [];
      view.dispatch(view.state.tr.setMeta(placeKey, null));
    }, AFTER_COMPOSING_MS);
  };

  return new Plugin<number | null>({
    key: placeKey,
    state: {
      init: () => null,
      apply(tr, place) {
        const placed = tr.getMeta(placeKey) as number | null | undefined;
        if (placed !== undefined) return placed;
        if (place === null) return null;
        // Behind the word being composed, but before what follows it. A paste
        // goes behind the one before.
        const isBehind =
          tr.getMeta("composition") !== undefined ||
          tr.getMeta("uiEvent") === "paste";
        const { pos, deletedAcross } = tr.mapping.mapResult(
          place,
          isBehind ? 1 : -1,
        );
        return deletedAcross ? null : pos;
      },
    },
    props: {
      handleDOMEvents: {
        paste(view, event) {
          event.preventDefault();
          const text = plainText(event.clipboardData);
          if (waiting.length > 0) {
            waiting.push(text);
          } else if (view.composing) {
            waiting.push(text);
            const place = view.state.selection.head;
            view.dispatch(view.state.tr.setMeta(placeKey, place));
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
