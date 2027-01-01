import { isLanguage, type Language } from "../../shared/i18n/i18n";

export interface Settings {
  language: Language;
}

/** The content of the file before its values are checked. */
export type StoredSettings = Readonly<Record<string, unknown>>;

/** A damaged file counts as an empty one. */
export function parseSettings(content: string): StoredSettings {
  try {
    // Some Windows tools start a file with a byte order mark.
    const value: unknown = JSON.parse(content.replace(/^\uFEFF/, ""));
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return value as StoredSettings;
    }
  } catch {
    // Not JSON.
  }
  return {};
}

export function formatSettings(stored: StoredSettings): string {
  return `${JSON.stringify(stored, null, 2)}\n`;
}

/** Checks each value on its own, so that a bad one does not reset the others. */
export function validSettings(
  { language }: StoredSettings,
  defaults: Settings,
): Settings {
  return {
    language:
      typeof language === "string" && isLanguage(language)
        ? language
        : defaults.language,
  };
}
