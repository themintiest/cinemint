import type { EditorView } from "@tiptap/pm/view";

import { joinLines } from "./join-lines";
import { marksForTyping } from "./paste-plain-text";

/**
 * Types over a selection of several lines. They become one line first, as with
 * Backspace, and the history keeps the new text in the same step.
 */
export function typeOverLines(
  view: EditorView,
  from: number,
  to: number,
  text: string,
): boolean {
  const { state } = view;
  const { selection } = state;
  if (view.composing || selection.$from.sameParent(selection.$to)) return false;
  if (from !== selection.from || to !== selection.to) return false;

  const tr = joinLines(state.tr, from, to);
  tr.replaceWith(from, from, state.schema.text(text, marksForTyping(state)));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * The same for changes without a key press of ours, such as text from the emoji
 * panel, or an input method that deletes the selection before it composes.
 */
export function changeOverLines(view: EditorView, event: InputEvent): boolean {
  const { inputType, data } = event;
  const { from, to } = view.state.selection;
  const isChanged =
    inputType === "insertText" && data
      ? typeOverLines(view, from, to, data)
      : inputType.startsWith("delete") && deleteOverLines(view, event);
  if (isChanged) event.preventDefault();
  return isChanged;
}

/**
 * Deletes a selection of several lines. The input methods of Windows also delete
 * the start of the word before it, and write it again as part of the new word.
 * The line still counts as one with text then, and keeps its ID and type.
 */
function deleteOverLines(view: EditorView, event: InputEvent): boolean {
  const { state } = view;
  const { $from, $to, from, to } = state.selection;
  const [target] = event.getTargetRanges();
  if (view.composing || $from.sameParent($to) || !target) return false;

  const start = view.posAtDOM(target.startContainer, target.startOffset);
  const end = view.posAtDOM(target.endContainer, target.endOffset);
  const before = from - Math.max($from.start(), Math.min(start, from));
  const after = Math.min($to.end(), Math.max(end, to)) - to;

  const tr = joinLines(state.tr, from, to);
  tr.delete(from - before, from + after);
  view.dispatch(tr.scrollIntoView());
  return true;
}
