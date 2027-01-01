import type { ElementType } from "./element-types";
import {
  FIXED_SHORTCUTS,
  type FixedShortcut,
  type KeyboardPlatform,
} from "./shortcuts";

/** Enter and Tab reach the other types easily. */
export const TYPES_WITH_SHORTCUT = [
  "sceneHeading",
  "subheader",
  "transition",
  "special",
  "shot",
] as const satisfies readonly ElementType[];

export type TypeWithShortcut = (typeof TYPES_WITH_SHORTCUT)[number];

/**
 * The key that starts a line of each type, together with Ctrl or Cmd: a small
 * letter or a digit, without the modifier.
 */
export type TypeShortcuts = Readonly<Record<TypeWithShortcut, string>>;

export const DEFAULT_TYPE_SHORTCUTS: TypeShortcuts = {
  sceneHeading: "e",
  subheader: "l",
  transition: "t",
  special: "k",
  shot: "g",
};

/** New, Open, Find, Bold, Italic and Underline, also before they work. */
const KEPT_FOR_APP = "nofbiu";

/** Cut, Copy, Paste, Select All; and Quit, Close, Hide, Minimize on macOS. */
const USED_BY_SYSTEM: Readonly<Record<KeyboardPlatform, string>> = {
  windows: "xcva",
  macos: "xcvaqwhm",
};

const MODIFIER = { windows: "Ctrl", macos: "Cmd" } as const;

/** The whole shortcut for a key, such as `Ctrl-e`. */
export function withModifier(key: string, platform: KeyboardPlatform): string {
  return `${MODIFIER[platform]}-${key}`;
}

/** Why a type cannot have a key. */
export type ShortcutProblem =
  | { reason: "notLetterOrDigit" }
  | { reason: "usedByCommand"; command: FixedShortcut }
  | { reason: "usedByType"; type: TypeWithShortcut }
  | { reason: "keptForApp" }
  | { reason: "usedBySystem" };

/** Why no type can have this key, whatever the other types have. */
function problemOfKey(
  key: string,
  platform: KeyboardPlatform,
): ShortcutProblem | null {
  if (!/^[a-z0-9]$/.test(key)) return { reason: "notLetterOrDigit" };
  const shortcut = withModifier(key, platform);
  const fixed = FIXED_SHORTCUTS[platform];
  for (const command of Object.keys(fixed) as FixedShortcut[]) {
    if (fixed[command].includes(shortcut)) {
      return { reason: "usedByCommand", command };
    }
  }
  if (KEPT_FOR_APP.includes(key)) return { reason: "keptForApp" };
  if (USED_BY_SYSTEM[platform].includes(key)) return { reason: "usedBySystem" };
  return null;
}

/** Gives `null` when the type can have the key. */
export function problemOfTypeShortcut(
  type: TypeWithShortcut,
  key: string,
  current: TypeShortcuts,
  platform: KeyboardPlatform,
): ShortcutProblem | null {
  const problem = problemOfKey(key, platform);
  if (problem) return problem;
  const other = TYPES_WITH_SHORTCUT.find(
    (other) => other !== type && current[other] === key,
  );
  return other ? { reason: "usedByType", type: other } : null;
}

/**
 * Checks each stored key on its own; a bad one falls back to its default. When
 * two types have the same key, the type whose default it is keeps it, and
 * otherwise the first in the order of `TYPES_WITH_SHORTCUT`.
 */
export function validTypeShortcuts(
  stored: Readonly<Record<string, unknown>>,
  platform: KeyboardPlatform,
): TypeShortcuts {
  const keys: Record<TypeWithShortcut, string> = { ...DEFAULT_TYPE_SHORTCUTS };
  for (const type of TYPES_WITH_SHORTCUT) {
    const key = stored[type];
    if (typeof key === "string" && !problemOfKey(key, platform)) {
      keys[type] = key;
    }
  }

  const hasDefault = (type: TypeWithShortcut) =>
    keys[type] === DEFAULT_TYPE_SHORTCUTS[type];
  const losesKey = (type: TypeWithShortcut, index: number) =>
    !hasDefault(type) &&
    TYPES_WITH_SHORTCUT.some(
      (other, otherIndex) =>
        other !== type &&
        keys[other] === keys[type] &&
        (hasDefault(other) || otherIndex < index),
    );
  // A type that falls back can need the key that another one has taken. This
  // ends, because each turn gives one more type its default.
  for (;;) {
    const loser = TYPES_WITH_SHORTCUT.find(losesKey);
    if (!loser) return keys;
    keys[loser] = DEFAULT_TYPE_SHORTCUTS[loser];
  }
}
