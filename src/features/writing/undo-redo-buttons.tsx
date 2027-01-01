import type { Command } from "@tiptap/pm/state";
import { type Editor, useEditorState } from "@tiptap/react";
import { type LucideIcon, Redo2, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { redo, stepsToRedo, stepsToUndo, undo } from "./undo-redo";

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
      aria-label={label}
      className="flex size-9 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
      disabled={isDisabled}
      onClick={() => {
        const { view } = editor;
        // First, because the editor only scrolls to the change with the focus.
        view.focus();
        command(view.state, view.dispatch, view);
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
    <div
      className="flex gap-1"
      onMouseDown={(event) => {
        // A click on a disabled button lands here, and would take the focus
        // off the page while the writer goes on typing.
        if (event.target === event.currentTarget) event.preventDefault();
      }}
    >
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
