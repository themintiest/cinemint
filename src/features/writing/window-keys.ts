import { keydownHandler } from "@tiptap/pm/keymap";
import { type Command, Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import type { KeyboardPlatform } from "../../core/shortcuts";
import { TEXT_FIELD } from "../../shared/text-field";

export const KEYBOARD_PLATFORM: KeyboardPlatform = /Mac/.test(
  navigator.platform,
)
  ? "macos"
  : "windows";

const POPUP = '[role="menu"], [role="dialog"]';

/**
 * Keys that work in the whole window, for example after a click beside the
 * page, except in another text field, which has its own keys. An open menu or
 * dialog covers the page, so the keys do nothing there.
 */
export function windowKeys(commands: Readonly<Record<string, Command>>) {
  const handleKeyDown = exactKeys(
    Object.entries(commands).map(([key, command]) => [key, takeKey(command)]),
  );
  const ignoreKey = exactKeys(
    Object.keys(commands).map((key) => [key, () => true]),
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
 * With Shift and Caps Lock, ProseMirror also tries a key as if Shift were not
 * pressed: Ctrl+Shift+T would act as Ctrl+T.
 */
function exactKeys(keys: [key: string, command: Command][]) {
  const hasShift = ([key]: [string, Command]) => key.includes("Shift-");
  const withShift = keydownHandler(Object.fromEntries(keys.filter(hasShift)));
  const withoutShift = keydownHandler(
    Object.fromEntries(keys.filter((entry) => !hasShift(entry))),
  );
  return (view: EditorView, event: KeyboardEvent) =>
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
  if (!view.hasFocus()) view.focus();
  command(view.state, view.dispatch, view);
}
