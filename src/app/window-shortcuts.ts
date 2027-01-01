import {
  FIXED_SHORTCUTS,
  type FixedShortcut,
  type KeyboardPlatform,
} from "../core/shortcuts";
import { isShortcut, POPUP } from "../shared/keyboard";

/**
 * Runs commands on their keys anywhere in the window, also in a text field and
 * while an input method is composing. Returns a function that stops this.
 */
export function listenForShortcuts<T extends FixedShortcut>(
  window: EventTarget,
  platform: KeyboardPlatform,
  commands: readonly T[],
  run: (command: T) => void,
): () => void {
  const onKeyDown = (event: Event) => {
    const press = event as KeyboardEvent;
    const command = commands.find((command) =>
      FIXED_SHORTCUTS[platform][command].some((key) => isShortcut(press, key)),
    );
    if (!command || event.defaultPrevented) return;
    // The webview has a command of its own for some of these keys.
    event.preventDefault();
    const { target } = event;
    const isInPopup = target instanceof Element && target.closest(POPUP);
    if (!press.repeat && !isInPopup) run(command);
  };
  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}
