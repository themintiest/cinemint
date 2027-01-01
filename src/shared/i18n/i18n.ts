import { createInstance, type i18n } from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./en.json";
import vi from "./vi.json";

// The language list. A new language needs one entry here and its own file.
export const resources = {
  vi: { translation: vi },
  en: { translation: en },
};

export type Language = keyof typeof resources;

export const LANGUAGES = Object.keys(resources) as Language[];

const FALLBACK: Language = "en";

export function isLanguage(value: string): value is Language {
  return Object.hasOwn(resources, value);
}

/** Finds the interface language for a language tag such as `vi-VN`. */
export function supportedLanguage(languageTag: string): Language {
  const language = languageTag.toLowerCase().split("-")[0] ?? "";
  return isLanguage(language) ? language : FALLBACK;
}

export function createTranslations(language: Language): i18n {
  const translations = createInstance();
  // With the resources in memory, init finishes before it returns.
  void translations.use(initReactI18next).init({
    lng: language,
    fallbackLng: FALLBACK,
    resources,
    // An empty text is on purpose: the tests list where it is allowed.
    returnEmptyString: true,
    // React escapes text itself, and the title bar shows plain text.
    interpolation: { escapeValue: false },
  });
  return translations;
}
