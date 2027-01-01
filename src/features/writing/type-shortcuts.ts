import { Extension } from "@tiptap/core";
import type { Plugin } from "@tiptap/pm/state";

import type { KeyboardPlatform } from "../../core/shortcuts";
import {
  TYPES_WITH_SHORTCUT,
  type TypeShortcuts,
  withModifier,
} from "../../core/type-shortcuts";
import { KEYBOARD_PLATFORM } from "../../shared/keyboard";
import { startLine } from "./enter-and-tab";
import { windowKeys } from "./window-keys";

/** Ctrl or Cmd with a letter or digit starts a line of one type, as Tab does. */
export function typeShortcutKeys(
  platform: KeyboardPlatform,
  getTypeShortcuts: () => TypeShortcuts,
): Plugin {
  return windowKeys(() => {
    const keys = getTypeShortcuts();
    return Object.fromEntries(
      TYPES_WITH_SHORTCUT.map((type) => [
        withModifier(keys[type], platform),
        startLine(() => type),
      ]),
    );
  });
}

export function createTypeShortcuts(getTypeShortcuts: () => TypeShortcuts) {
  return Extension.create({
    name: "typeShortcuts",
    addProseMirrorPlugins: () => [
      typeShortcutKeys(KEYBOARD_PLATFORM, getTypeShortcuts),
    ],
  });
}
