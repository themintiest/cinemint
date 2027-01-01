import type { KeyboardPlatform } from "../core/shortcuts";

export const KEYBOARD_PLATFORM: KeyboardPlatform = /Mac/.test(
  navigator.platform,
)
  ? "macos"
  : "windows";

/** Covers the page while it is open, so the keys of the page do nothing. */
export const POPUP = '[role="menu"], [role="dialog"]';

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

/**
 * The small letter or digit of a key press, whatever keys are held with it. Uses
 * the same rules as the keymap of the editor, so that a shortcut works on the
 * keyboard it was chosen on. Gives `null` for any other key.
 */
export function letterOrDigit({
  key,
  keyCode,
}: Pick<KeyboardEvent, "key" | "keyCode">): string | null {
  if (/^[a-z0-9]$/i.test(key)) return key.toLowerCase();
  // A keyboard where the key types something else, such as a Russian letter, or
  // the accents in the digit row of the Vietnamese and French keyboards.
  const base = String.fromCharCode(keyCode);
  return key.length === 1 && key !== " " && /^[A-Z0-9]$/.test(base)
    ? base.toLowerCase()
    : null;
}

const SILENT_KEYS = [
  "Alt",
  "AltGraph",
  "CapsLock",
  "Control",
  "Fn",
  "Meta",
  "NumLock",
  "Process",
  "Shift",
  "Unidentified",
];

/** Whether a key says nothing yet: a modifier, or a key an input method took. */
export function isSilentKey(key: string): boolean {
  return SILENT_KEYS.includes(key);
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
