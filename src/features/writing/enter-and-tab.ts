import {
  type Command,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";

import type { ElementType } from "../../core/element-types";
import { KEY_RULES, typeAfterEnterOnEmpty } from "../../core/enter-and-tab";
import { newId } from "../../core/new-id";
import { splitElement } from "../../core/split-element";
import { elementValues, toEditorAttributes } from "./conversion";
import { elementNodes, selectedElementNodes } from "./elements-in-document";
import { ownStep } from "./own-step";
import { changeElementType } from "./set-element-type";

// Each command makes one undo step, and leaves the key alone while an input
// method is composing, because a change could lose the letters being composed.

/** Splits a line with text, and changes the type of an empty one. */
export const pressEnter: Command = ownStep((state, dispatch, view) => {
  if (view?.composing) return false;

  const tr = state.tr;
  if (deleteBetweenLines(tr)) {
    dispatch?.(tr.scrollIntoView());
    return true;
  }

  // `deleteSelection` could remove the first line with its page break.
  tr.delete(tr.selection.from, tr.selection.to);
  const [line] = selectedElementNodes(tr.selection);
  if (!line) return false;

  const { node, position } = line;
  const values = elementValues(node);
  const size = node.content.size;
  if (size === 0) {
    changeElementType(tr, line, typeAfterEnterOnEmpty(values.type));
  } else {
    const cursor = tr.selection.from;
    const offset = cursor - position - 1;
    const place = offset === 0 ? "start" : offset === size ? "end" : "middle";
    const [first, second] = splitElement(values, place, newId());
    tr.split(cursor, 1, [
      { type: node.type, attrs: toEditorAttributes(second) },
    ]);
    const attributes = toEditorAttributes(first);
    if (!node.hasMarkup(node.type, attributes)) {
      tr.setNodeMarkup(position, null, attributes);
    }
  }
  if (tr.docChanged) dispatch?.(tr.scrollIntoView());
  return true;
});

/**
 * Deletes a selection that leaves text in its last line, without joining the
 * lines: the line that Enter would start is already there. Joining and
 * splitting again would change IDs and types, and a scene or a page break could
 * disappear.
 */
function deleteBetweenLines(tr: Transaction): boolean {
  const { $from, $to, from, to } = tr.selection;
  if ($from.sameParent($to) || to === $to.end()) return false;

  const last = elementNodes(tr.doc, from, to).at(-1);
  if (!last) return false;

  // From the end, so that the earlier positions stay valid.
  tr.delete(last.position + 1, to);
  tr.delete($from.after(), last.position);
  tr.delete(from, $from.end());
  const start = tr.mapping.map(last.position + 1);
  tr.setSelection(TextSelection.create(tr.doc, start));
  return true;
}

/**
 * Changes the type of an empty line, and adds a new one after a line with text.
 * With several lines selected, that is the last of them; nothing is deleted.
 */
export function startLine(typeAfter: (type: ElementType) => ElementType) {
  return ownStep((state, dispatch, view) => {
    if (view?.composing) return false;

    const line = selectedElementNodes(state.selection).at(-1);
    if (!line) return false;

    const tr = state.tr;
    const { node, position } = line;
    const type = typeAfter(elementValues(node).type);
    let target = position;
    if (node.content.size === 0) {
      changeElementType(tr, line, type);
    } else {
      target += node.nodeSize;
      const attributes = toEditorAttributes({ id: newId(), type });
      tr.insert(target, node.type.create(attributes));
    }
    tr.setSelection(TextSelection.create(tr.doc, target + 1));
    dispatch?.(tr.scrollIntoView());
    return true;
  });
}

export const pressTab = startLine((type) => KEY_RULES[type].tab);

/**
 * Adds a line break inside the element, in the types that allow one. It can
 * replace a selection, and the line where that starts is the one that stays.
 */
export const pressShiftEnter: Command = ownStep((state, dispatch, view) => {
  if (view?.composing) return false;

  const { $from, $to, from, to, empty } = state.selection;
  const [line] = elementNodes(state.doc, from, from);
  if (!line) return false;

  if (KEY_RULES[elementValues(line.node).type].shiftEnterBreaksLine) {
    const marks =
      state.storedMarks ?? (empty ? $from.marks() : $from.marksAcross($to));
    // `insertText` could replace the first line with its page break.
    const tr = state.tr.replaceWith(from, to, state.schema.text("\n", marks));
    tr.setSelection(TextSelection.create(tr.doc, from + 1));
    dispatch?.(tr.scrollIntoView());
  }
  return true;
});
