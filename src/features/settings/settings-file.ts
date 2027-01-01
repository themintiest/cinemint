import {
  DEFAULT_TYPE_SHORTCUTS,
  TYPES_WITH_SHORTCUT,
  type TypeShortcuts,
  validTypeShortcuts,
} from "../../core/type-shortcuts";
import { isLanguage, type Language } from "../../shared/i18n/i18n";
import { KEYBOARD_PLATFORM } from "../../shared/keyboard";

export interface Settings {
  language: Language;
  typeShortcuts: TypeShortcuts;
}

/** The defaults that depend on the system. */
export type SystemDefaults = Pick<Settings, "language">;

/** The content of the file before its values are checked. */
export type StoredSettings = Readonly<Record<string, unknown>>;

/** A damaged file counts as an empty one. */
export function parseSettings(content: string): StoredSettings {
  try {
    // Some Windows tools start a file with a byte order mark.
    const value: unknown = JSON.parse(content.replace(/^\uFEFF/, ""));
    return asGroup(value);
  } catch {
    // Not JSON.
  }
  return {};
}

/** Anything other than a group of named values counts as an empty one. */
function asGroup(value: unknown): StoredSettings {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as StoredSettings)
    : {};
}

export function formatSettings(stored: StoredSettings): string {
  return `${JSON.stringify(stored, null, 2)}\n`;
}

/** Checks each value on its own, so that a bad one does not reset the others. */
export function validSettings(
  { language, typeShortcuts }: StoredSettings,
  defaults: SystemDefaults,
): Settings {
  return {
    language:
      typeof language === "string" && isLanguage(language)
        ? language
        : defaults.language,
    typeShortcuts: validTypeShortcuts(
      asGroup(typeShortcuts),
      KEYBOARD_PLATFORM,
    ),
  };
}

/** The values to change. Of the shortcuts, only those that change. */
export interface SettingsChanges extends Partial<
  Omit<Settings, "typeShortcuts">
> {
  typeShortcuts?: Partial<TypeShortcuts>;
}

/** Changes the settings, or adds changes to earlier ones. */
export function mergeChanges<T extends SettingsChanges>(
  earlier: T,
  changes: SettingsChanges,
): T {
  const { typeShortcuts } = changes;
  return {
    ...earlier,
    ...changes,
    ...(typeShortcuts && {
      typeShortcuts: { ...earlier.typeShortcuts, ...typeShortcuts },
    }),
  };
}

/** Adds changes to the content of the file, and keeps everything else in it. */
export function withChanges(
  stored: StoredSettings,
  { typeShortcuts, ...changes }: SettingsChanges,
): StoredSettings {
  const next = { ...stored, ...changes };
  return typeShortcuts
    ? {
        ...next,
        typeShortcuts: storedTypeShortcuts(
          asGroup(stored.typeShortcuts),
          typeShortcuts,
        ),
      }
    : next;
}

/**
 * Only the keys that differ from their default, so that the others follow a
 * default that changes in a later version. Bad keys go, because a duplicate
 * could become valid through the change. So do keys that a change now takes:
 * another running copy of the app can have stored them.
 */
function storedTypeShortcuts(
  stored: StoredSettings,
  changes: Partial<TypeShortcuts>,
): StoredSettings | undefined {
  const next = { ...validTypeShortcuts(stored, KEYBOARD_PLATFORM), ...changes };
  const taken = Object.values(changes);
  const keys: Record<string, unknown> = { ...stored };
  for (const type of TYPES_WITH_SHORTCUT) {
    const key = next[type];
    const isLeftOut =
      key === DEFAULT_TYPE_SHORTCUTS[type] ||
      (!changes[type] && taken.includes(key));
    // JSON leaves out a value that is undefined.
    keys[type] = isLeftOut ? undefined : key;
  }
  const isEmpty = Object.values(keys).every((key) => key === undefined);
  return isEmpty ? undefined : keys;
}
