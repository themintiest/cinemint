import { Extension, type Extensions } from "@tiptap/core";
import { UndoRedo } from "@tiptap/extensions";
import {
  isHistoryTransaction,
  redo as redoInHistory,
  redoDepth,
  undo as undoInHistory,
  undoDepth,
} from "@tiptap/pm/history";
import { keymap } from "@tiptap/pm/keymap";
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
  type SelectionBookmark,
} from "@tiptap/pm/state";

import { FIXED_SHORTCUTS, type KeyboardPlatform } from "../../core/shortcuts";
import { asOwnStep, deletesSelection, endOwnSteps } from "./own-step";

const STEPS_KEPT = 1000;

/** How many steps can be undone, and redone. */
export const stepsToUndo = (state: EditorState) => undoDepth(state) as number;
export const stepsToRedo = (state: EditorState) => redoDepth(state) as number;

/** The selection after each step that can be undone or redone, oldest first. */
const selectionsKey = new PluginKey<readonly SelectionBookmark[]>(
  "selectionsAfterSteps",
);

/**
 * Remembers where the cursor was after each step. The history remembers only
 * where it was before, and guesses on redo: it can choose the line below a new
 * one, or stay far away from a line whose type changes.
 */
function selectionsAfterSteps() {
  return new Plugin<readonly SelectionBookmark[]>({
    key: selectionsKey,
    state: {
      init: () => [],
      apply(tr, selections, oldState, newState) {
        if (!tr.docChanged || isHistoryTransaction(tr)) return selections;
        const before = stepsToUndo(oldState);
        const count = stepsToUndo(newState);
        // The history drops its oldest steps, several at a time.
        const dropped = count < before ? before + 1 - count : 0;
        return [
          ...selections.slice(dropped, dropped + count - 1),
          tr.selection.getBookmark(),
        ];
      },
    },
  });
}

// Neither command runs while an input method is composing, because it could
// lose the letters being composed.

export const undo: Command = (state, dispatch, view) =>
  !view?.composing && undoInHistory(state, dispatch);

export const redo: Command = (state, dispatch, view) =>
  !view?.composing &&
  redoInHistory(
    state,
    dispatch &&
      ((tr) => {
        const after = selectionsKey.getState(state)?.[stepsToUndo(state)];
        dispatch(after ? tr.setSelection(after.resolve(tr.doc)) : tr);
      }),
  );

/** Undo in the menus of the webview, which has a history of its own. */
function undoFromWebview() {
  return new Plugin({
    props: {
      handleDOMEvents: {
        beforeinput(view, event) {
          if (!event.inputType.startsWith("history")) return false;
          event.preventDefault();
          const command = event.inputType === "historyUndo" ? undo : redo;
          command(view.state, view.dispatch, view);
          return true;
        },
      },
    },
  });
}

export function undoRedoKeys(platform: KeyboardPlatform): Plugin {
  const { undo: undoKeys, redo: redoKeys } = FIXED_SHORTCUTS[platform];
  return keymap(
    Object.fromEntries([
      ...undoKeys.map((key) => [key, undo] as const),
      ...redoKeys.map((key) => [key, redo] as const),
    ]),
  );
}

const platform = /Mac/.test(navigator.platform) ? "macos" : "windows";

/**
 * Tiptap's undo history with our keys and steps. These must be the first
 * extensions of the editor, in this order: the plugins of the last extension
 * run first.
 */
export const undoRedo: Extensions = [
  Extension.create({
    name: "undoSteps",
    // After the history, whose new state the first one reads, and after all
    // plugins that add to a step.
    addProseMirrorPlugins: () => [selectionsAfterSteps(), endOwnSteps()],
    dispatchTransaction({ transaction, next }) {
      const { state } = this.editor;
      next(
        deletesSelection(state, transaction)
          ? asOwnStep(transaction)
          : transaction,
      );
    },
  }),
  UndoRedo.extend({ addKeyboardShortcuts: () => ({}) }).configure({
    depth: STEPS_KEPT,
  }),
  Extension.create({
    name: "undoRedoControls",
    // Before the history, which handles the undo of the webview in its own way.
    addProseMirrorPlugins: () => [undoRedoKeys(platform), undoFromWebview()],
  }),
];
