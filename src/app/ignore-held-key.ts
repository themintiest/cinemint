/**
 * Ignores the repeats of a key that is still held down, until a new press.
 * Enter held on a button that moves the focus to the page would go on there,
 * and replace the selected text.
 */
export function ignoreHeldKey(window: Window): void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.repeat) {
      stop();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const stop = () => {
    window.removeEventListener("keydown", onKeyDown, { capture: true });
    window.removeEventListener("keyup", stop, { capture: true });
  };
  // Before the editor, which listens on the page.
  window.addEventListener("keydown", onKeyDown, { capture: true });
  window.addEventListener("keyup", stop, { capture: true });
}
