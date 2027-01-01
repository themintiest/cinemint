import { keydownHandler } from "@tiptap/pm/keymap";
import { type Command, Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import { POPUP } from "../../shared/keyboard";
import { TEXT_FIELD } from "../../shared/text-field";

type KeyHandler = (view: EditorView, event: KeyboardEvent) => boolean;

/**
 * Keys that work in the whole window, for example after a click beside the
 * page, except in another text field, which has its own keys. An open menu or
 * dialog covers the page, so the keys do nothing there. Nor do they while the
 * page is read-only, when the focus can be outside the dialog. The keys are
 * asked for at each press, because the writer can change some of them.
 */
export function windowKeys(
  getCommands: () => Readonly<Record<string, Command>>,
) {
  const handleKeyDown: KeyHandler = (view, event) =>
    exactKeys(
      Object.entries(getCommands()).map(([key, command]) => [
        key,
        takeKey(command),
      ]),
    )(view, event);
  const ignoreKey: KeyHandler = (view, event) =>
    exactKeys(Object.keys(getCommands()).map((key) => [key, () => true]))(
      view,
      event,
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
        const handle =
          isIn(POPUP) || !view.editable ? ignoreKey : handleKeyDown;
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
 * With Shift and Caps Lock, ProseMirror also tries a key as if Shift were not
 * pressed: Ctrl+Shift+T would act as Ctrl+T.
 */
function exactKeys(keys: [key: string, command: Command][]): KeyHandler {
  const hasShift = ([key]: [string, Command]) => key.includes("Shift-");
  const withShift = keydownHandler(Object.fromEntries(keys.filter(hasShift)));
  const withoutShift = keydownHandler(
    Object.fromEntries(keys.filter((entry) => !hasShift(entry))),
  );
  return (view, event) =>
    (event.shiftKey ? withShift : withoutShift)(view, event);
}

/** Keeps the key from the webview, also when the command has nothing to do. */
function takeKey(command: Command): Command {
  return (_state, _dispatch, view) => {
    if (!view || view.composing) return false;
    runInEditor(command, view);
    return true;
  };
}

/** Runs a command with the focus on the page, without which it cannot scroll. */
export function runInEditor(command: Command, view: EditorView): void {
  if (!view.editable) return;
  if (!view.hasFocus()) view.focus();
  command(view.state, view.dispatch, view);
}
