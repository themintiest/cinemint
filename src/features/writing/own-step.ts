import { closeHistory } from "@tiptap/pm/history";
import {
  type Command,
  type EditorState,
  Plugin,
  type Transaction,
} from "@tiptap/pm/state";

const OWN_STEP = "ownUndoStep";

/**
 * Makes each change of a command an undo step of its own, however quickly the
 * writer types before and after it. What the app adds to the change, such as a
 * new element ID, belongs to the same step.
 */
export function ownStep(command: Command): Command {
  return (state, dispatch, view) =>
    command(state, dispatch && ((tr) => dispatch(asOwnStep(tr))), view);
}

/** The same for a transaction that is not made by one of our commands. */
export function asOwnStep(tr: Transaction): Transaction {
  // This ends the step before. endOwnSteps() ends this one.
  return tr.docChanged ? closeHistory(tr).setMeta(OWN_STEP, true) : tr;
}

/**
 * Ends the step of a command, so that typing after it starts a new one. Must
 * run after every plugin that adds something to the step.
 */
export function endOwnSteps(): Plugin {
  return new Plugin({
    appendTransaction: (transactions, _oldState, newState) =>
      transactions.some((tr) => tr.getMeta(OWN_STEP) === true)
        ? closeHistory(newState.tr)
        : null,
  });
}

/**
 * Whether a transaction only deletes the selected text. The editor and the
 * webview do this in several ways, such as Cut, that are not our commands.
 */
export function deletesSelection(
  { doc, selection: { empty, from, to } }: EditorState,
  tr: Transaction,
): boolean {
  return (
    !empty &&
    tr.docChanged &&
    // An input method can replace the selection while it is composing.
    tr.getMeta("composition") === undefined &&
    // Not the changed positions: the editor can remove or rebuild whole lines.
    tr.doc.textContent ===
      doc.textBetween(0, from) + doc.textBetween(to, doc.content.size)
  );
}

export interface CompositionState {
  /** The number that the editor gave the last word being composed. */
  id: unknown;
  /** The editor is preparing for a new word, and can delete the selection. */
  isStarting: boolean;
}

/**
 * Prepares each transaction for the history. Selected text that a change
 * removes must come back with one undo, also when it was typed just before.
 */
export function separateSelection(
  state: EditorState,
  tr: Transaction,
  composition: CompositionState,
): Transaction {
  if (deletesSelection(state, tr)) {
    if (!composition.isStarting) return asOwnStep(tr);
    // The new word joins this step only beside the deleted text, and the editor
    // can delete the whole first line. That line keeps its ID and type here.
    const { from, to } = state.selection;
    return closeHistory(state.tr.delete(from, to));
  }

  const id: unknown = tr.getMeta("composition");
  const isSameWord = id !== undefined && id === composition.id;
  // Only the step before ends: the rest of the new text belongs to this one.
  return tr.docChanged && !state.selection.empty && !isSameWord
    ? closeHistory(tr)
    : tr;
}
