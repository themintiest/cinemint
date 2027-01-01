/** Linux has the keys of Windows. */
export type KeyboardPlatform = "windows" | "macos";

export type FixedShortcut = "save" | "saveAs" | "undo" | "redo" | "settings";

/** The shortcuts that the writer cannot change. All keys of a list work. */
export const FIXED_SHORTCUTS: Readonly<
  Record<KeyboardPlatform, Readonly<Record<FixedShortcut, readonly string[]>>>
> = {
  windows: {
    save: ["Ctrl-s"],
    saveAs: ["Ctrl-Shift-s", "F12"],
    undo: ["Ctrl-z"],
    redo: ["Ctrl-Shift-z"],
    settings: ["Ctrl-,"],
  },
  macos: {
    save: ["Cmd-s"],
    saveAs: ["Cmd-Shift-s"],
    undo: ["Cmd-z"],
    redo: ["Cmd-Shift-z"],
    settings: ["Cmd-,"],
  },
};
