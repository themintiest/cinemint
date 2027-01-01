import type { KeyboardPlatform } from "../core/shortcuts";

export const KEYBOARD_PLATFORM: KeyboardPlatform = /Mac/.test(
  navigator.platform,
)
  ? "macos"
  : "windows";

/** Covers the page while it is open, so the keys of the page do nothing. */
export const POPUP = '[role="menu"], [role="dialog"], [role="alertdialog"]';

type KeyPress = Pick<
  KeyboardEvent,
  "altKey" | "code" | "ctrlKey" | "key" | "metaKey" | "shiftKey"
>;

/** Whether exactly these keys are pressed, such as `Ctrl-Shift-s` or `F12`. */
export function isShortcut(press: KeyPress, shortcut: string): boolean {
  const modifiers = shortcut.split("-");
  const key = modifiers.pop();
  return (
    press.ctrlKey === modifiers.includes("Ctrl") &&
    press.metaKey === modifiers.includes("Cmd") &&
    press.shiftKey === modifiers.includes("Shift") &&
    // AltGr is Ctrl+Alt on Windows, and types letters.
    !press.altKey &&
    (press.key.toLowerCase() === key?.toLowerCase() ||
      // A keyboard without Latin letters, such as a Russian one.
      (/^[^\0-\x7f]$/.test(press.key) &&
        press.code === `Key${key?.toUpperCase()}`))
  );
}

/** A shortcut for showing: a name for its modifiers, and its key in capitals. */
export function shortcutParts(shortcut: string) {
  const modifiers = shortcut.split("-");
  const key = modifiers.pop()?.toUpperCase() ?? "";
  const withShift = modifiers.includes("Shift");
  if (modifiers.includes("Cmd")) {
    return { key, modifiers: withShift ? "macosShift" : "macos" } as const;
  }
  if (modifiers.includes("Ctrl")) {
    return { key, modifiers: withShift ? "windowsShift" : "windows" } as const;
  }
  return { key, modifiers: "single" } as const;
}
