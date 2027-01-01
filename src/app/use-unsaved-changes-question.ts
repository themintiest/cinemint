import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";

import type {
  AskAboutUnsavedChanges,
  UnsavedChangesAnswer,
} from "../features/document-file";
import { useDialogOverPage } from "../features/writing";

/**
 * Asks over the page what to do with unsaved changes, for everything that
 * closes a screenplay. The answer comes when the page can be used again. Ask
 * only after `endWord`, and one question at a time.
 */
export function useUnsavedChangesQuestion(editor: Editor | null) {
  const { isOpen, open, close } = useDialogOverPage(editor);
  const [name, setName] = useState("");
  const answer = useRef<UnsavedChangesAnswer>("cancel");
  const giveAnswer = useRef<(answer: UnsavedChangesAnswer) => void>(null);

  const ask: AskAboutUnsavedChanges = useCallback(
    (name) =>
      new Promise((resolve) => {
        setName(name);
        giveAnswer.current = resolve;
        open();
      }),
    [open],
  );
  // After the effect of useDialogOverPage that gives the page back.
  useEffect(() => {
    if (isOpen) return;
    giveAnswer.current?.(answer.current);
    giveAnswer.current = null;
  }, [isOpen]);

  return {
    ask,
    dialog: {
      isOpen,
      name,
      onAnswer: (chosen: UnsavedChangesAnswer) => {
        answer.current = chosen;
        close();
      },
    },
  };
}
