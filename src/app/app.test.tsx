import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";

import { createTranslations } from "../shared/i18n/i18n";
import { App } from "./app";

test("the window has a toolbar above the page, and nothing else before the editor starts", () => {
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createTranslations("vi")}>
      <App setWindowTitle={() => Promise.resolve()} />
    </I18nextProvider>,
  );

  expect(markup).toMatch(
    /^<div [^>]*><header [^>]*><\/header><main [^>]*><div><\/div><\/main><\/div>$/,
  );
});
