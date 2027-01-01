import type { Editor } from "@tiptap/react";
import {
  type MouseEventHandler,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { AFTER_COMPOSING_MS } from "./composition";
import { finishWord, leavePage } from "./leave-page";

export interface DialogOverPage {
  isOpen: boolean;
  /** Also true shortly before the dialog opens, while a word ends. */
  isBusy: () => boolean;
  open: () => void;
  close: () => void;
  /** For the button that opens the dialog. */
  trigger: { onMouseDown: MouseEventHandler; onClick: MouseEventHandler };
}

/**
 * Opens and closes a dialog over the page. The text and the selection stay as
 * they are, and closing puts the focus back where it was. The dialog must leave
 * the focus alone when it closes.
 */
export function useDialogOverPage(editor: Editor | null): DialogOverPage {
  const [isOpen, setIsOpen] = useState(false);
  const isBusy = useRef(false);
  const origin = useRef<Element | null>(null);
  /** Where the focus was when a press interrupted a word. */
  const pressed = useRef<{ origin: Element | null }>(null);

  // The editor reads a word only some time after its end, and a shortcut can
  // come before that.
  const wordEndedAt = useRef(-Infinity);
  useEffect(() => {
    const onEnd = () => {
      wordEndedAt.current = performance.now();
    };
    window.addEventListener("compositionend", onEnd, { capture: true });
    return () =>
      window.removeEventListener("compositionend", onEnd, { capture: true });
  }, []);

  const start = useCallback(
    (press: { origin: Element | null } | null) => {
      if (isBusy.current) return;
      isBusy.current = true;
      origin.current = press ? press.origin : document.activeElement;
      const hasJustEnded =
        performance.now() - wordEndedAt.current < AFTER_COMPOSING_MS;
      if (!editor) setIsOpen(true);
      else {
        void finishWord(editor.view, hasJustEnded).then(() => setIsOpen(true));
      }
    },
    [editor],
  );
  const open = useCallback(() => {
    // Nothing would end the word, so the dialog would open at a random moment.
    if (!editor?.view.composing) start(null);
  }, [editor, start]);

  const comeBack = useRef<() => void>(null);
  // Before the dialog takes the focus.
  useLayoutEffect(() => {
    if (isOpen && editor) comeBack.current = leavePage(editor, origin.current);
  }, [editor, isOpen]);
  // After the dialog has given up the rest of the window, which it makes inert.
  useEffect(() => {
    if (isOpen) return;
    comeBack.current?.();
    comeBack.current = null;
  }, [isOpen]);

  return {
    isOpen,
    isBusy: () => isBusy.current,
    open,
    close: () => {
      isBusy.current = false;
      setIsOpen(false);
    },
    trigger: {
      onMouseDown: (event) => {
        const isInterrupting = event.button === 0 && editor?.view.composing;
        pressed.current = isInterrupting
          ? { origin: document.activeElement }
          : null;
        // The focus stays where the writer is. Only a word that is being
        // composed needs it to move: that makes the input method finish it.
        if (!isInterrupting) event.preventDefault();
      },
      // Without a press of the mouse, the click comes from the keyboard.
      onClick: ({ detail }) => start(detail > 0 ? pressed.current : null),
    },
  };
}
