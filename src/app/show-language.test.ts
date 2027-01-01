import { expect, test } from "vitest";

import { openSettings } from "../features/settings";
import { inMemorySettingsStore } from "../features/settings/in-memory-settings-store";
import { createTranslations } from "../shared/i18n/i18n";
import { showLanguage } from "./show-language";

test("the interface follows the language in the settings", async () => {
  const settings = await openSettings(inMemorySettingsStore(), {
    language: "vi",
  });
  const translations = createTranslations("vi");
  const html = { lang: "" };
  showLanguage(settings, translations, html);
  expect(html.lang).toBe("vi");

  settings.change({ language: "en" });
  expect(html.lang).toBe("en");
  expect(translations.t("settings.title")).toBe("Settings");

  settings.change({ language: "vi" });
  expect(translations.t("settings.title")).toBe("Cài đặt");
});
