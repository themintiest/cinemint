import { useTranslation } from "react-i18next";

import type { OpenProblem } from "./document-file";
import { ProblemNotice } from "./problem-notice";

interface OpenProblemNoticeProps {
  problem: OpenProblem;
  onClose: () => void;
}

/** Says why a file did not open. The open screenplay is still on the page. */
export function OpenProblemNotice({
  problem: { name, reason },
  onClose,
}: OpenProblemNoticeProps) {
  const { t } = useTranslation();
  return (
    <ProblemNotice
      closeLabel={t("openProblem.close")}
      message={t(`openProblem.${reason}`, { name })}
      onClose={onClose}
    />
  );
}
