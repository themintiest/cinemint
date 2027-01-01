import { POPUP } from "../shared/keyboard";

/**
 * Runs an action of the app, unlike those of the editor, on one of the keys,
 * such as `Ctrl-,`. Returns a function that stops it.
 */
export function onWindowShortcut(
  window: Window,
  keys: readonly string[],
  run: () => void,
): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    // Moving the focus would break off the word of an input method.
    if (event.isComposing) return;
    if (!keys.some((key) => isPressed(key, event))) return;
    event.preventDefault();
    const { target } = event;
    const isInPopup = target instanceof Element && target.closest(POPUP);
    if (!isInPopup && !event.repeat) run();
  };
  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}

function isPressed(shortcut: string, event: KeyboardEvent): boolean {
  const parts = shortcut.split("-");
  const key = parts.pop();
  return (
    event.key.toLowerCase() === key &&
    event.ctrlKey === parts.includes("Ctrl") &&
    event.metaKey === parts.includes("Cmd") &&
    event.shiftKey === parts.includes("Shift") &&
    !event.altKey
  );
}
