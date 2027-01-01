import type { Editor } from "@tiptap/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { finishWord, leavePage } from "./leave-page";

export interface DialogOverPage {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  /** For the button that opens the dialog. */
  trigger: { onMouseDown: () => void; onClick: () => void };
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
  const pressed = useRef<{ origin: Element | null; wasComposing: boolean }>(
    null,
  );

  const open = useCallback(() => {
    if (isBusy.current) return;
    isBusy.current = true;
    origin.current = pressed.current?.origin ?? document.activeElement;
    const wasComposing = pressed.current?.wasComposing ?? false;
    pressed.current = null;
    if (!editor) setIsOpen(true);
    else void finishWord(editor, wasComposing).then(() => setIsOpen(true));
  }, [editor]);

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
    open,
    close: () => {
      isBusy.current = false;
      setIsOpen(false);
    },
    trigger: {
      // The click itself comes after the webview has moved the focus, which
      // also makes an input method finish its word.
      onMouseDown: () => {
        pressed.current = {
          origin: document.activeElement,
          wasComposing: editor?.view.composing ?? false,
        };
      },
      onClick: open,
    },
  };
}
