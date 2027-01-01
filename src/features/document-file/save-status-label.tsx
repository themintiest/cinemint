import { useTranslation } from "react-i18next";

import type { SaveStatus } from "./document-file";

interface SaveStatusLabelProps {
  status: SaveStatus;
  onSave: () => void;
}

/** Says whether the file holds the screenplay, with a Save button if not. */
export function SaveStatusLabel({ status, onSave }: SaveStatusLabelProps) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3 text-sm">
      {/* Always there, because screen readers announce only what changes. */}
      <p className="flex items-center gap-2" role="status">
        {status === "unsaved" && (
          <span
            aria-hidden
            className="size-2.5 rounded-full border border-foreground bg-unsaved"
          />
        )}
        {status !== "none" && t(`saveStatus.${status}`)}
      </p>
      {status === "unsaved" && (
        <button
          className="h-8 rounded-md border border-control bg-card px-3 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onSave}
          type="button"
        >
          {t("file.save")}
        </button>
      )}
    </div>
  );
}
