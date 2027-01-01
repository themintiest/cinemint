import type { Editor } from "@tiptap/core";

import { AFTER_COMPOSING_MS } from "./composition";
import { ignoreHeldKey } from "./ignore-held-key";

/** Our own handlers of these events run also while the page is read-only. */
const EDITS = ["beforeinput", "cut", "drop", "paste"];

/**
 * Waits until the word that an input method is composing is in the document, and
 * any word that follows at once. Until then, neither the focus nor the selection
 * may change. A word can end without an event, so this looks again and again.
 */
export async function finishWord(
  view: { readonly composing: boolean },
  hasJustEnded: boolean,
): Promise<void> {
  let isWriting = hasJustEnded || view.composing;
  while (isWriting) {
    isWriting = view.composing;
    await new Promise((resolve) => setTimeout(resolve, AFTER_COMPOSING_MS));
    isWriting ||= view.composing;
  }
}

/**
 * Makes the input method finish the word that it is composing, and waits until
 * the whole word is in the document. The focus stays on the page.
 */
export async function endWord(editor: Editor): Promise<void> {
  const { view } = editor;
  const isComposing = view.composing;
  // Losing the focus is the only thing that ends a word everywhere.
  if (isComposing) view.dom.blur();
  // A word can also have ended just before this, without being read yet.
  await finishWord(view, true);
  if (isComposing && !editor.isDestroyed) view.focus();
}

/** Waits for a word that is being composed, and lets the writer finish it. */
export function waitForWord(editor: Editor): Promise<void> {
  return finishWord(editor.view, true);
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
  const { doc, selection } = editor.state;

  return () => {
    EDITS.forEach((type) =>
      dom.removeEventListener(type, stop, { capture: true }),
    );
    if (editor.isDestroyed) return;
    // The webview can still change the selection of a read-only page.
    const { state } = editor;
    if (state.doc.eq(doc) && !state.selection.eq(selection)) {
      const bookmark = selection.getBookmark();
      editor.view.dispatch(state.tr.setSelection(bookmark.resolve(state.doc)));
    }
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
