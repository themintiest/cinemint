import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";

import { createTranslations } from "../shared/i18n/i18n";
import { App } from "./app";

test("the window shows a blank page, without text or controls", () => {
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createTranslations("vi")}>
      <App setWindowTitle={() => Promise.resolve()} />
    </I18nextProvider>,
  );

  expect(markup).toMatch(/^<main [^>]*><div [^>]*><\/div><\/main>$/);
});
