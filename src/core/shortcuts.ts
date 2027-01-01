import type { ElementType } from "./element-types";

/** Linux has the keys of Windows. */
export type KeyboardPlatform = "windows" | "macos";

export type FixedShortcut =
  "new" | "open" | "save" | "saveAs" | "undo" | "redo" | "settings";

/** The shortcuts that the writer cannot change. All keys of a list work. */
export const FIXED_SHORTCUTS: Readonly<
  Record<KeyboardPlatform, Readonly<Record<FixedShortcut, readonly string[]>>>
> = {
  windows: {
    new: ["Ctrl-n"],
    open: ["Ctrl-o"],
    save: ["Ctrl-s"],
    saveAs: ["Ctrl-Shift-s", "F12"],
    undo: ["Ctrl-z"],
    redo: ["Ctrl-Shift-z"],
    settings: ["Ctrl-,"],
  },
  macos: {
    new: ["Cmd-n"],
    open: ["Cmd-o"],
    save: ["Cmd-s"],
    saveAs: ["Cmd-Shift-s"],
    undo: ["Cmd-z"],
    redo: ["Cmd-Shift-z"],
    settings: ["Cmd-,"],
  },
};

/**
 * The letter that starts a line of each type, together with Ctrl or Cmd. Enter
 * and Tab reach the other types easily.
 */
export const TYPE_SHORTCUTS: Readonly<Partial<Record<ElementType, string>>> = {
  sceneHeading: "e",
  subheader: "l",
  transition: "t",
  special: "k",
  shot: "g",
};
