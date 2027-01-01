import type { i18n } from "i18next";

import type { SettingsService } from "../features/settings";

/** Keeps the whole interface in the chosen language. */
export function showLanguage(
  settings: SettingsService,
  translations: i18n,
  html: { lang: string },
): void {
  const show = () => {
    const { language } = settings.getState().settings;
    html.lang = language;
    if (translations.language !== language) {
      void translations.changeLanguage(language);
    }
  };
  show();
  settings.subscribe(show);
}
