import type { Command } from "@tiptap/pm/state";
import { type Editor, useEditorState } from "@tiptap/react";
import { type LucideIcon, Redo2, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
  redo,
  runOutsideEditor,
  stepsToRedo,
  stepsToUndo,
  undo,
} from "./undo-redo";
import { runInEditor } from "./window-keys";

interface StepButtonProps {
  editor: Editor;
  command: Command;
  label: string;
  icon: LucideIcon;
  isDisabled: boolean;
}

function StepButton({
  editor,
  command,
  label,
  icon: Icon,
  isDisabled,
}: StepButtonProps) {
  return (
    <button
      aria-disabled={isDisabled}
      aria-label={label}
      className="flex size-9 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-disabled:opacity-40 aria-disabled:hover:bg-transparent"
      onClick={({ detail }) => {
        // Pressed with the keyboard: the focus stays here, because the next
        // Enter must not go to the text.
        if (detail === 0) runOutsideEditor(command, editor.view);
        // Also when disabled, so that a click never takes the focus off the
        // page. A disabled button would also drop the focus of the keyboard.
        else runInEditor(command, editor.view);
      }}
      title={label}
      type="button"
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}

export function UndoRedoButtons({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const { canUndo, canRedo } = useEditorState({
    editor,
    selector: ({ editor: { state } }) => ({
      canUndo: stepsToUndo(state) > 0,
      canRedo: stepsToRedo(state) > 0,
    }),
  });

  return (
    <div className="flex gap-1">
      <StepButton
        command={undo}
        editor={editor}
        icon={Undo2}
        isDisabled={!canUndo}
        label={t("history.undo")}
      />
      <StepButton
        command={redo}
        editor={editor}
        icon={Redo2}
        isDisabled={!canRedo}
        label={t("history.redo")}
      />
    </div>
  );
}
