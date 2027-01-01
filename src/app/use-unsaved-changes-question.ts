import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";

import type {
  AskAboutUnsavedChanges,
  UnsavedChangesAnswer,
  UnsavedChangesQuestion,
} from "../features/document-file";
import { useDialogOverPage } from "../features/writing";

/**
 * Asks over the page what to do with unsaved changes, for everything that
 * closes a screenplay. The answer comes when the page can be used again. Ask
 * only after `endWord`, and one question at a time.
 */
export function useUnsavedChangesQuestion(editor: Editor | null) {
  const { isOpen, open, close } = useDialogOverPage(editor);
  const [question, setQuestion] = useState<UnsavedChangesQuestion>({
    name: "",
    isExpected: true,
  });
  const answer = useRef<UnsavedChangesAnswer>("cancel");
  const giveAnswer = useRef<(answer: UnsavedChangesAnswer) => void>(null);

  const ask: AskAboutUnsavedChanges = useCallback(
    (asked) =>
      new Promise((resolve) => {
        setQuestion(asked);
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
      ...question,
      onAnswer: (chosen: UnsavedChangesAnswer) => {
        answer.current = chosen;
        close();
      },
    },
  };
}
