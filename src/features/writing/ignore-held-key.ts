const MODIFIERS = ["Shift", "Control", "Alt", "Meta"];

/**
 * Ignores the repeats of a key that is still held down, until a new press.
 * Enter held on a button that moves the focus to the page would go on there,
 * and replace the selected text.
 */
export function ignoreHeldKey(window: Window): void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.repeat) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // Other than a letter, these keys do not end the repeats on macOS.
    if (MODIFIERS.includes(event.key)) return;
    window.removeEventListener("keydown", onKeyDown, { capture: true });
  };
  // Before the editor, which listens on the page. The release of a key does not
  // end this, because it can be another key than the one held down.
  window.addEventListener("keydown", onKeyDown, { capture: true });
}
