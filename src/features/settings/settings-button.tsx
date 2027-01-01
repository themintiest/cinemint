import { Settings } from "lucide-react";
import type { MouseEventHandler } from "react";
import { useTranslation } from "react-i18next";

/** The entry for the bottom of the side bar. */
export function SettingsButton({
  trigger,
}: {
  trigger: { onMouseDown: MouseEventHandler; onClick: MouseEventHandler };
}) {
  const { t } = useTranslation();

  return (
    <button
      aria-haspopup="dialog"
      className="flex w-full cursor-default flex-col items-center gap-1 rounded-md px-1 py-2 text-xs outline-none select-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      {...trigger}
      type="button"
    >
      <Settings aria-hidden className="size-5" />
      {t("settings.open")}
    </button>
  );
}
