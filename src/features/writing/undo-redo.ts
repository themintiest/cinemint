import { Extension, type Extensions } from "@tiptap/core";
import { UndoRedo } from "@tiptap/extensions";
import {
  isHistoryTransaction,
  redo as redoInHistory,
  redoDepth,
  undo as undoInHistory,
  undoDepth,
} from "@tiptap/pm/history";
import { keydownHandler } from "@tiptap/pm/keymap";
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
  type SelectionBookmark,
  type Transaction,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import { FIXED_SHORTCUTS, type KeyboardPlatform } from "../../core/shortcuts";
import {
  type CompositionState,
  endOwnSteps,
  separateSelection,
} from "./own-step";

const STEPS_KEPT = 1000;

/** How many steps can be undone, and redone. */
export const stepsToUndo = (state: EditorState) => undoDepth(state) as number;
export const stepsToRedo = (state: EditorState) => redoDepth(state) as number;

interface StepSelections {
  before: SelectionBookmark;
  after: SelectionBookmark;
}

/** One entry for each step that can be undone or redone, oldest first. */
const selectionsKey = new PluginKey<readonly StepSelections[]>(
  "stepSelections",
);

/**
 * Remembers the selection before and after each step. The history itself
 * guesses after a redo: it can choose the line below a new one, or stay far
 * away from a line whose type changes.
 */
function stepSelections() {
  return new Plugin<readonly StepSelections[]>({
    key: selectionsKey,
    state: {
      init: () => [],
      apply(tr, steps, oldState, newState) {
        if (!tr.docChanged || isHistoryTransaction(tr)) return steps;
        const previous = stepsToUndo(oldState);
        const count = stepsToUndo(newState);
        // The history drops its oldest steps, several at a time.
        const dropped = count < previous ? previous + 1 - count : 0;
        const earlier = steps.slice(dropped, dropped + count - 1);
        const continued = count === previous ? steps[count - 1] : undefined;
        return [
          ...earlier,
          {
            before: continued?.before ?? oldState.selection.getBookmark(),
            after: tr.selection.getBookmark(),
          },
        ];
      },
    },
  });
}

// Neither command runs while an input method is composing, because it could
// lose the letters being composed.

export const undo: Command = (state, dispatch, view) => {
  if (view?.composing) return false;
  const step = selectionsKey.getState(state)?.[stepsToUndo(state) - 1];
  return undoInHistory(state, dispatch && select(step?.before, dispatch));
};

export const redo: Command = (state, dispatch, view) => {
  if (view?.composing) return false;
  const step = selectionsKey.getState(state)?.[stepsToUndo(state)];
  return redoInHistory(state, dispatch && select(step?.after, dispatch));
};

function select(
  selection: SelectionBookmark | undefined,
  dispatch: (tr: Transaction) => void,
) {
  return (tr: Transaction) => {
    dispatch(selection ? tr.setSelection(selection.resolve(tr.doc)) : tr);
  };
}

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

const TEXT_FIELD = "input, textarea, [contenteditable]";
const POPUP = '[role="menu"], [role="dialog"]';

/**
 * The keys work in the whole window, for example after a click beside the page,
 * except in another text field, which has its own undo. An open menu or dialog
 * covers the page, so the keys do nothing there.
 */
export function undoRedoKeys(platform: KeyboardPlatform): Plugin {
  const { undo: undoKeys, redo: redoKeys } = FIXED_SHORTCUTS[platform];
  const handleKeyDown = keydownHandler(
    Object.fromEntries([
      ...undoKeys.map((key) => [key, takeKey(undo)] as const),
      ...redoKeys.map((key) => [key, takeKey(redo)] as const),
    ]),
  );
  const ignoreKey = keydownHandler(
    Object.fromEntries(
      [...undoKeys, ...redoKeys].map((key) => [key, () => true]),
    ),
  );
  return new Plugin({
    props: { handleKeyDown },
    view(view) {
      const window = view.dom.ownerDocument.defaultView;
      const onKeyDown = (event: KeyboardEvent) => {
        const { target } = event;
        if (event.defaultPrevented) return;
        const isIn = (selector: string) =>
          target instanceof Element && target.closest(selector) !== null;
        // The page is a text field too: the editor has handled its keys.
        if (isIn(TEXT_FIELD)) return;
        // Ignored, not left alone: the webview would send its own undo.
        const handle = isIn(POPUP) ? ignoreKey : handleKeyDown;
        if (handle(view, event)) event.preventDefault();
      };
      window?.addEventListener("keydown", onKeyDown);
      return {
        destroy: () => window?.removeEventListener("keydown", onKeyDown),
      };
    },
  });
}

/**
 * Keeps the key also when there is nothing to undo or redo. Otherwise
 * ProseMirror would try Ctrl+Shift+Z again as Ctrl+Z when Caps Lock is on.
 */
function takeKey(command: Command): Command {
  return (_state, _dispatch, view) => {
    if (!view || view.composing) return false;
    runInEditor(command, view);
    return true;
  };
}

/** Runs a command with the focus on the page, without which it cannot scroll. */
export function runInEditor(command: Command, view: EditorView): void {
  if (!view.hasFocus()) view.focus();
  command(view.state, view.dispatch, view);
}

/**
 * Runs a command and leaves the focus where it is. Lending it to the page would
 * not work: the editor can take it back a moment later.
 */
export function runOutsideEditor(command: Command, view: EditorView): void {
  if (!command(view.state, view.dispatch, view)) return;
  // Without the focus, the editor leaves the caret of the webview where it was.
  // The writer would come back to it there, while the keys change another line.
  view.dom.ownerDocument.getSelection()?.removeAllRanges();
  const { node } = view.domAtPos(view.state.selection.head);
  const line = node instanceof Element ? node : node.parentElement;
  line?.scrollIntoView({ block: "nearest" });
}

/** The editor handles the same event right after this, before the microtask. */
function watchCompositionStart(composition: CompositionState) {
  return new Plugin({
    props: {
      handleDOMEvents: {
        compositionstart() {
          composition.isStarting = true;
          queueMicrotask(() => {
            composition.isStarting = false;
          });
          return false;
        },
      },
    },
  });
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
    addProseMirrorPlugins() {
      return [
        watchCompositionStart(this.storage),
        stepSelections(),
        endOwnSteps(),
      ];
    },
    addStorage: (): CompositionState => ({ id: undefined, isStarting: false }),
    dispatchTransaction({ transaction, next }) {
      const marked = separateSelection(
        this.editor.state,
        transaction,
        this.storage,
      );
      this.storage.id = transaction.getMeta("composition") ?? this.storage.id;
      next(marked);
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
