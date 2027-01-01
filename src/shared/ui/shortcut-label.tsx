import { useTranslation } from "react-i18next";

import { shortcutParts } from "../keyboard";

/** Shows a key such as `Ctrl-Shift-s` as the system writes it. */
export function ShortcutLabel({ shortcut }: { shortcut: string | undefined }) {
  const { t } = useTranslation();
  if (!shortcut) return null;

  const { modifiers, key } = shortcutParts(shortcut);
  return (
    <kbd className="pl-4 font-sans text-xs text-muted-foreground">
      {t(`shortcut.${modifiers}`, { key })}
    </kbd>
  );
}
