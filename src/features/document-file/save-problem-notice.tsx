import { useTranslation } from "react-i18next";

import type { SaveProblem } from "./document-file";
import { ProblemNotice } from "./problem-notice";

interface SaveProblemNoticeProps {
  problem: SaveProblem;
  onSaveAs: () => void;
  onClose: () => void;
}

/** Says why the last save failed. */
export function SaveProblemNotice({
  problem: { name, reason },
  onSaveAs,
  onClose,
}: SaveProblemNoticeProps) {
  const { t } = useTranslation();
  return (
    <ProblemNotice
      closeLabel={t("saveProblem.close")}
      message={t(`saveProblem.${reason}`, { name })}
      onClose={onClose}
    >
      <button
        className="h-8 shrink-0 rounded-md bg-primary px-3 text-primary-foreground outline-none hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-destructive-soft"
        onClick={onSaveAs}
        type="button"
      >
        {t("file.saveAs")}
      </button>
    </ProblemNotice>
  );
}
