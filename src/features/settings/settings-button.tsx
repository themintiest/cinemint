import { Settings } from "lucide-react";
import { useTranslation } from "react-i18next";

/** The entry for the bottom of the side bar. */
export function SettingsButton({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();

  return (
    <button
      aria-haspopup="dialog"
      className="flex w-full cursor-default flex-col items-center gap-1 rounded-md px-1 py-2 text-xs outline-none select-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onOpen}
      // A click leaves the focus where the writer was, to return there later.
      onMouseDown={(event) => event.preventDefault()}
      type="button"
    >
      <Settings aria-hidden className="size-5" />
      {t("settings.open")}
    </button>
  );
}
