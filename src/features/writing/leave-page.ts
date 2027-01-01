import type { Editor } from "@tiptap/core";

import { AFTER_COMPOSING_MS } from "./composition";
import { ignoreHeldKey } from "./ignore-held-key";

/** Our own handlers of these events run also while the page is read-only. */
const EDITS = ["beforeinput", "cut", "drop", "paste"];

/**
 * Waits until the word that an input method is composing is in the document.
 * Until then, neither the focus nor the selection may change.
 */
export async function finishWord(
  editor: Editor,
  wasComposing: boolean,
): Promise<void> {
  const { view } = editor;
  if (view.composing) {
    await new Promise((resolve) =>
      view.dom.addEventListener("compositionend", resolve, { once: true }),
    );
  } else if (!wasComposing) return;
  await new Promise((resolve) => setTimeout(resolve, AFTER_COMPOSING_MS));
}

/**
 * Makes the page read-only while a dialog covers it. Moving the focus is not
 * enough: WebKit sends keys to the selection wherever the focus is. Returns the
 * function that makes the page editable again, with the same selection, and
 * puts the focus back on `origin`.
 */
export function leavePage(editor: Editor, origin: Element | null): () => void {
  const { dom } = editor.view;
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  EDITS.forEach((type) => dom.addEventListener(type, stop, { capture: true }));
  editor.setEditable(false, false);

  return () => {
    EDITS.forEach((type) =>
      dom.removeEventListener(type, stop, { capture: true }),
    );
    if (editor.isDestroyed) return;
    editor.setEditable(true, false);
    returnToPage(editor);
    // Through the page also here, because only that shows the selection again.
    if (
      origin instanceof HTMLElement &&
      origin !== document.body &&
      !dom.contains(origin)
    ) {
      origin.focus();
    }
  };
}

/** Gives the focus to the page after a control that disappears. */
export function returnToPage(editor: Editor): void {
  ignoreHeldKey(window);
  // Focusing the element alone could move the cursor.
  editor.view.focus();
}
