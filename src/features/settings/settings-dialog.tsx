import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { FixedShortcutList } from "./fixed-shortcut-list";
import { LanguageSetting } from "./language-setting";
import type { SettingsService } from "./settings-service";
import { TypeShortcutSettings } from "./type-shortcut-settings";

interface SettingsDialogProps {
  settings: SettingsService;
  isOpen: boolean;
  onClose: () => void;
}

/** The settings of the app on this machine. Each change applies at once. */
export function SettingsDialog({
  settings,
  isOpen,
  onClose,
}: SettingsDialogProps) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(
    settings.subscribe,
    settings.getState,
    settings.getState,
  );

  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open={isOpen}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          className="fixed inset-0 z-50 bg-overlay"
          // A right-click does not close the dialog, and must not take the focus
          // out of it, from where Tab would reach the rest of the window.
          onMouseDown={(event) => event.preventDefault()}
        />
        <Dialog.Popup
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-2rem)] w-112 max-w-[calc(100vw-2rem)] -translate-1/2 flex-col rounded-lg bg-card shadow-page outline-none"
          // The app puts the focus back where it was.
          finalFocus={false}
        >
          <Dialog.Title className="px-6 pt-6 pb-3 text-lg font-semibold">
            {t("settings.title")}
          </Dialog.Title>
          {/* Never hidden, so that a screen reader notices the new text. */}
          <div role="status">
            {!state.isStored && (
              <p className="mx-6 mb-4 rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
                {t("settings.notStored")}
              </p>
            )}
          </div>
          <div className="flex min-h-0 flex-col gap-6 overflow-y-auto px-6 pt-1 pb-6">
            <LanguageSetting
              language={state.settings.language}
              onChange={(language) => settings.change({ language })}
            />
            <TypeShortcutSettings
              onChange={(typeShortcuts) => settings.change({ typeShortcuts })}
              typeShortcuts={state.settings.typeShortcuts}
            />
            <FixedShortcutList />
          </div>
          <Dialog.Close
            aria-label={t("settings.close")}
            className="absolute top-5 right-5 rounded-md p-2 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X aria-hidden className="size-4" />
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
