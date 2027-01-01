import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";

import { openSettings } from "../features/settings";
import { inMemorySettingsStore } from "../features/settings/in-memory-settings-store";
import { createTranslations } from "../shared/i18n/i18n";
import { App } from "./app";

test("the window has Settings, a toolbar above the page, and nothing else before the editor starts", async () => {
  const settings = await openSettings(inMemorySettingsStore(), {
    language: "vi",
  });
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createTranslations("vi")}>
      <App setWindowTitle={() => Promise.resolve()} settings={settings} />
    </I18nextProvider>,
  );

  expect(markup).toMatch(
    /^<div [^>]*><div [^>]*><button [^>]*><svg .*<\/svg>Cài đặt<\/button><\/div><div [^>]*><header [^>]*><\/header><main [^>]*><div><\/div><\/main><\/div><\/div>$/,
  );
});
