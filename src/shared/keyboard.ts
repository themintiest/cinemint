import type { KeyboardPlatform } from "../core/shortcuts";

export const KEYBOARD_PLATFORM: KeyboardPlatform = /Mac/.test(
  navigator.platform,
)
  ? "macos"
  : "windows";

/** Selects what covers the page while it is open, and keeps the keys there. */
export const POPUP = '[role="menu"], [role="dialog"]';
