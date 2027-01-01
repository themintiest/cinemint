import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { SaveProblem } from "./document-file";

interface SaveProblemNoticeProps {
  problem: SaveProblem;
  onSaveAs: () => void;
  onClose: () => void;
}

/**
 * Says why the last save failed. Not a dialog: the writer may be typing again,
 * and the next Enter must go to the page.
 */
export function SaveProblemNotice({
  problem: { name, reason },
  onSaveAs,
  onClose,
}: SaveProblemNoticeProps) {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 items-center justify-center gap-3 bg-destructive-soft px-4 py-2 text-sm text-destructive">
      <p className="max-w-3xl" role="alert">
        {t(`saveProblem.${reason}`, { name })}
      </p>
      <button
        className="h-8 shrink-0 rounded-md bg-primary px-3 text-primary-foreground outline-none hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-destructive-soft"
        onClick={onSaveAs}
        type="button"
      >
        {t("file.saveAs")}
      </button>
      <button
        aria-label={t("saveProblem.close")}
        className="shrink-0 rounded-sm p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onClose}
        type="button"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
