import { useTranslation } from "react-i18next";

import { shortcutParts } from "../keyboard";

/** Gives a function that writes a key such as `Ctrl-Shift-s` as the system does. */
export function useShortcutText(): (shortcut: string) => string {
  const { t } = useTranslation();
  return (shortcut) => {
    const { modifiers, key } = shortcutParts(shortcut);
    return t(`shortcut.${modifiers}`, { key });
  };
}

/** Shows a key such as `Ctrl-Shift-s` as the system writes it. */
export function ShortcutLabel({ shortcut }: { shortcut: string | undefined }) {
  const shortcutText = useShortcutText();
  if (!shortcut) return null;

  return (
    <kbd className="pl-4 font-sans text-xs text-muted-foreground">
      {shortcutText(shortcut)}
    </kbd>
  );
}
