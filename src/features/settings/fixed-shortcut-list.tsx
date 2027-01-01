import { useId } from "react";
import { useTranslation } from "react-i18next";

import { FIXED_SHORTCUTS, type FixedShortcut } from "../../core/shortcuts";
import { KEYBOARD_PLATFORM } from "../../shared/keyboard";
import { ShortcutLabel } from "../../shared/ui/shortcut-label";

const SHORTCUTS = FIXED_SHORTCUTS[KEYBOARD_PLATFORM];

/** The shortcuts that cannot be changed. */
export function FixedShortcutList() {
  const { t } = useTranslation();
  const headingId = useId();

  return (
    <section>
      <h3 className="mb-2 text-sm font-medium" id={headingId}>
        {t("fixedShortcuts.title")}
      </h3>
      <ul aria-labelledby={headingId} className="flex flex-col gap-1 px-2">
        {(Object.keys(SHORTCUTS) as FixedShortcut[]).map((command) => (
          <li key={command} className="flex justify-between text-sm">
            {t(`fixedShortcuts.${command}`)}
            <span>
              {SHORTCUTS[command].map((shortcut) => (
                <ShortcutLabel key={shortcut} shortcut={shortcut} />
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
