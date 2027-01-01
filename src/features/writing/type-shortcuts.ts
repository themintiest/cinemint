import type { Plugin } from "@tiptap/pm/state";

import { ELEMENT_TYPES } from "../../core/element-types";
import { type KeyboardPlatform, TYPE_SHORTCUTS } from "../../core/shortcuts";
import { startLine } from "./enter-and-tab";
import { windowKeys } from "./window-keys";

const MODIFIER = { windows: "Ctrl", macos: "Cmd" } as const;

/** Ctrl or Cmd with a letter starts a line of one type, as Tab does. */
export function typeShortcutKeys(platform: KeyboardPlatform): Plugin {
  return windowKeys(
    Object.fromEntries(
      ELEMENT_TYPES.flatMap((type) => {
        const letter = TYPE_SHORTCUTS[type];
        return letter
          ? [[`${MODIFIER[platform]}-${letter}`, startLine(() => type)]]
          : [];
      }),
    ),
  );
}
