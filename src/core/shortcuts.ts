/** Linux has the keys of Windows. */
export type KeyboardPlatform = "windows" | "macos";

export type FixedShortcut = "undo" | "redo";

/**
 * The shortcuts that the writer cannot change. The first key of each list is
 * the usual one on that system, and the others also work.
 */
export const FIXED_SHORTCUTS: Readonly<
  Record<KeyboardPlatform, Readonly<Record<FixedShortcut, readonly string[]>>>
> = {
  windows: { undo: ["Ctrl-z"], redo: ["Ctrl-y", "Ctrl-Shift-z"] },
  macos: { undo: ["Cmd-z"], redo: ["Cmd-Shift-z"] },
};
