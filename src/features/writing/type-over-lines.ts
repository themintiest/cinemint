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
