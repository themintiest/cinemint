import { baseKeymap } from "@tiptap/pm/commands";
import { keydownHandler } from "@tiptap/pm/keymap";
import { type Command, type EditorState, Plugin } from "@tiptap/pm/state";

import { elementNodes } from "./elements-in-document";
import { joinLines } from "./join-lines";
import { ownStep } from "./own-step";
import { changeElementType } from "./set-element-type";

// Inside the text of a line, the webview deletes the letters itself. It also
// gets the key while an input method is composing, because a change could lose
// the letters being composed.

/** The line of the cursor with its neighbors, or null while text is selected. */
function linesAtCursor({ doc, selection }: EditorState) {
  if (!selection.empty) return null;
  const { from, $from } = selection;
  const [line] = elementNodes(doc, from, from);
  if (!line) return null;
  return {
    ...line,
    offset: $from.parentOffset,
    hasLineAbove: line.position > 0,
    hasLineBelow: line.position + line.node.nodeSize < doc.content.size,
  };
}

const isEmptyDialogue = (state: EditorState) => {
  const line = linesAtCursor(state);
  return (
    line?.node.attrs.elementType === "dialogue" && line.node.content.size === 0
  );
};

/** From the end of the text of one line to the start of the next. */
const BETWEEN_LINES = 2;

const deleteSelected: Command = (state, dispatch) => {
  const { empty, from, to } = state.selection;
  if (empty) return false;
  dispatch?.(joinLines(state.tr, from, to).scrollIntoView());
  return true;
};

/**
 * Joins a line with the one above it. An empty Dialogue becomes an Action first,
 * so that the writer can leave a conversation without adding a line.
 */
export const pressBackspace: Command = ownStep((state, dispatch, view) => {
  if (view?.composing) return false;
  if (deleteSelected(state, dispatch, view)) return true;

  const line = linesAtCursor(state);
  if (!line || line.offset > 0) return false;

  const tr = state.tr;
  if (isEmptyDialogue(state)) {
    changeElementType(tr, line, "action");
  } else if (line.hasLineAbove) {
    const cursor = state.selection.from;
    joinLines(tr, cursor - BETWEEN_LINES, cursor);
  }
  if (tr.docChanged) dispatch?.(tr.scrollIntoView());
  // Also on the first line, where the webview could remove the line itself.
  return true;
});

/** Joins a line with the one below it. */
export const pressDelete: Command = ownStep((state, dispatch, view) => {
  if (view?.composing) return false;
  if (deleteSelected(state, dispatch, view)) return true;

  const line = linesAtCursor(state);
  if (!line || line.offset < line.node.content.size) return false;

  if (line.hasLineBelow) {
    const cursor = state.selection.from;
    const tr = joinLines(state.tr, cursor, cursor + BETWEEN_LINES);
    dispatch?.(tr.scrollIntoView());
  }
  return true;
});

/**
 * ProseMirror's keys with our own Backspace and Delete, also where they are
 * pressed with other keys, such as Ctrl+Backspace, or Ctrl+H on macOS.
 */
export const baseKeys: Readonly<Record<string, Command>> = Object.fromEntries(
  Object.entries(baseKeymap).map(([key, command]) => {
    if (command === baseKeymap.Backspace) return [key, pressBackspace];
    if (command === baseKeymap.Delete) return [key, pressDelete];
    return [key, ownStep(command)];
  }),
);

/**
 * Stops a Backspace that is held down once it reaches an empty Dialogue line.
 * The press that empties the line must not change its type, and the one that
 * changes the type must not go on to delete the name of the character above.
 */
export function stopHeldBackspace(): Plugin {
  let hasStopped = false;
  const handleBackspace = keydownHandler(
    Object.fromEntries(
      Object.entries(baseKeys)
        .filter(([, command]) => command === pressBackspace)
        .map(([key]) => [
          key,
          (state, _dispatch, view) => {
            if (view?.composing) return false;
            hasStopped ||= isEmptyDialogue(state);
            return hasStopped;
          },
        ]),
    ),
  );
  return new Plugin({
    props: {
      handleKeyDown(view, event) {
        if (!event.repeat) hasStopped = false;
        return handleBackspace(view, event) && event.repeat;
      },
    },
  });
}

/** As long as ProseMirror ignores an Enter that ended a composition. */
const KEY_OF_COMPOSITION_MS = 200;

/**
 * Ignores the Backspace or Delete that ended a composition. WebKit, on macOS, can
 * report the key after the end, when the line is already empty. Without this,
 * deleting the last letter would also change or join the line. WebView2 reports
 * the key before the end, so there the next key is already a new press.
 */
export function ignoreKeyOfComposition(): Plugin {
  let endedAt = -Infinity;
  const wouldChangeLines = keydownHandler(
    Object.fromEntries(
      Object.entries(baseKeys)
        .filter(([, run]) => run === pressBackspace || run === pressDelete)
        .map(([key, run]) => [
          key,
          (state, _dispatch, view) =>
            state.selection.empty && run(state, undefined, view),
        ]),
    ),
  );
  return new Plugin({
    props: {
      handleDOMEvents: {
        compositionend(_view, event) {
          // With text left, the key that follows is meant for the line itself.
          if (!event.data) endedAt = Date.now();
          return false;
        },
      },
      handleKeyDown: (view, event) =>
        Date.now() - endedAt < KEY_OF_COMPOSITION_MS &&
        wouldChangeLines(view, event),
    },
  });
}
