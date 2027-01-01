import { Menu } from "@base-ui/react/menu";
import { File } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import { FIXED_SHORTCUTS } from "../core/shortcuts";
import { KEYBOARD_PLATFORM } from "../shared/keyboard";
import { TEXT_FIELD } from "../shared/text-field";
import { ShortcutLabel } from "../shared/ui/shortcut-label";

export const FILE_COMMANDS = ["new", "open", "save", "saveAs"] as const;

export type FileCommand = (typeof FILE_COMMANDS)[number];

interface FileMenuProps {
  /** Takes the focus back to the page first, for the writer to go on typing. */
  onCommand: (command: FileCommand) => void;
}

export function FileMenu({ onCommand }: FileMenuProps) {
  const { t } = useTranslation();
  const hasChosen = useRef(false);

  return (
    <Menu.Root
      modal={false}
      onOpenChange={(isOpen) => {
        if (isOpen) hasChosen.current = false;
      }}
    >
      <Menu.Trigger className="flex cursor-default flex-col items-center gap-1 rounded-md py-2 text-xs outline-none select-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-accent-strong">
        <File aria-hidden className="size-5" />
        {t("file.menu")}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          align="start"
          className="z-50"
          side="right"
          sideOffset={8}
        >
          <Menu.Popup
            className="max-h-(--available-height) min-w-64 overflow-y-auto rounded-md border border-control bg-card p-1 shadow-page outline-none"
            finalFocus={() =>
              // A click on the page closes the menu and already has the focus.
              !hasChosen.current && !document.activeElement?.matches(TEXT_FIELD)
            }
          >
            {FILE_COMMANDS.map((command) => (
              <Menu.Item
                key={command}
                className="flex cursor-default items-center justify-between rounded-sm px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-accent"
                label={t(`file.${command}`)}
                onClick={() => {
                  hasChosen.current = true;
                  onCommand(command);
                }}
              >
                {t(`file.${command}`)}
                <span className="flex">
                  {FIXED_SHORTCUTS[KEYBOARD_PLATFORM][command].map(
                    (shortcut) => (
                      <ShortcutLabel key={shortcut} shortcut={shortcut} />
                    ),
                  )}
                </span>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
