import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useTranslation } from "react-i18next";

import type { UnsavedChangesAnswer } from "./document-file";

interface UnsavedChangesDialogProps {
  isOpen: boolean;
  /** The name of the screenplay with the changes. */
  name: string;
  onAnswer: (answer: UnsavedChangesAnswer) => void;
}

const BUTTON =
  "h-9 rounded-md px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card";
const OTHER_BUTTON = `${BUTTON} border border-control bg-card hover:bg-accent`;

/** Asks before anything that would close a screenplay with unsaved changes. */
export function UnsavedChangesDialog({
  isOpen,
  name,
  onAnswer,
}: UnsavedChangesDialogProps) {
  const { t } = useTranslation();
  return (
    <AlertDialog.Root
      // Escape. A click beside the question does not answer it.
      onOpenChange={(open) => {
        if (!open) onAnswer("cancel");
      }}
      open={isOpen}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop
          className="fixed inset-0 z-50 bg-overlay"
          // Keeps the focus in the dialog.
          onMouseDown={(event) => event.preventDefault()}
        />
        <AlertDialog.Popup
          className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100vh-2rem)] w-112 max-w-[calc(100vw-2rem)] -translate-1/2 overflow-y-auto rounded-lg bg-card p-6 shadow-page outline-none"
          // The app puts the focus back where it was.
          finalFocus={false}
        >
          <AlertDialog.Title className="mb-2 text-lg font-semibold wrap-anywhere">
            {t("unsavedChanges.title", { name })}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-sm">
            {t("unsavedChanges.message")}
          </AlertDialog.Description>
          {/* Save comes first, so it has the focus when the dialog opens. */}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button
              className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`}
              onClick={() => onAnswer("save")}
              type="button"
            >
              {t("unsavedChanges.save")}
            </button>
            <button
              className={OTHER_BUTTON}
              onClick={() => onAnswer("dontSave")}
              type="button"
            >
              {t("unsavedChanges.dontSave")}
            </button>
            <button
              className={OTHER_BUTTON}
              onClick={() => onAnswer("cancel")}
              type="button"
            >
              {t("unsavedChanges.cancel")}
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
