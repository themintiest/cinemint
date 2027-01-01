import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";

import {
  createTranslations,
  type Language,
  LANGUAGES,
} from "../../shared/i18n/i18n";
import { LanguageSetting } from "./language-setting";

test.each(LANGUAGES)("in %s, each language has its own name", (language) => {
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createTranslations(language)}>
      <LanguageSetting language={language} onChange={() => undefined} />
    </I18nextProvider>,
  );
  const names: Record<Language, string> = { vi: "Tiếng Việt", en: "English" };
  for (const option of LANGUAGES) {
    expect(markup).toContain(`<span lang="${option}">${names[option]}</span>`);
  }
  expect(markup.match(/aria-checked="true"/g)).toHaveLength(1);
});
