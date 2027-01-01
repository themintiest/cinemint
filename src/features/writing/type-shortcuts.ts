import type { Plugin } from "@tiptap/pm/state";

import { ELEMENT_TYPES, type ElementType } from "../../core/element-types";
import { type KeyboardPlatform, TYPE_SHORTCUTS } from "../../core/shortcuts";
import { startLine } from "./enter-and-tab";
import { windowKeys } from "./window-keys";

const MODIFIER = { windows: "Ctrl", macos: "Cmd" } as const;

/** The key for a line of this type, such as `Ctrl-e`, if it has one. */
export function typeShortcut(
  type: ElementType,
  platform: KeyboardPlatform,
): string | undefined {
  const letter = TYPE_SHORTCUTS[type];
  return letter && `${MODIFIER[platform]}-${letter}`;
}

/** Ctrl or Cmd with a letter starts a line of one type, as Tab does. */
export function typeShortcutKeys(platform: KeyboardPlatform): Plugin {
  return windowKeys(
    Object.fromEntries(
      ELEMENT_TYPES.flatMap((type) => {
        const key = typeShortcut(type, platform);
        return key ? [[key, startLine(() => type)]] : [];
      }),
    ),
  );
}
