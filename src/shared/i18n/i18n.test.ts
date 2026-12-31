import { describe, expect, test } from "vitest";

import { createTranslations, resources, supportedLanguage } from "./i18n";

/** Lists every text with its full key, such as `window.title`. */
function listTexts(value: unknown, key = ""): [key: string, text: string][] {
  if (typeof value === "string") return [[key, value]];
  if (typeof value !== "object" || value === null) {
    throw new Error(`${key} is not a text or a group of texts`);
  }
  return Object.entries(value).flatMap(([name, child]) =>
    listTexts(child, key ? `${key}.${name}` : name),
  );
}

/** Maps every key to the placeholders in its text. */
function placeholders(translation: unknown) {
  return Object.fromEntries(
    listTexts(translation).map(([key, text]) => [
      key,
      (text.match(/\{\{.*?\}\}/g) ?? []).sort(),
    ]),
  );
}

test.each([
  ["vi", "vi"],
  ["vi-VN", "vi"],
  ["VI-vn", "vi"],
  ["en", "en"],
  ["en-US", "en"],
  ["en-GB", "en"],
  ["fr-FR", "en"],
  ["ja", "en"],
  // Not Vietnamese, although it starts with the same letters.
  ["vie-VN", "en"],
  // Linux without a configured language.
  ["c", "en"],
  ["", "en"],
])("system language %j gives %s", (languageTag, expected) => {
  expect(supportedLanguage(languageTag)).toBe(expected);
});

describe.each(Object.entries(resources))("%s", (_, { translation }) => {
  test("has the same keys and placeholders as English", () => {
    expect(placeholders(translation)).toEqual(
      placeholders(resources.en.translation),
    );
  });

  test("has no empty text", () => {
    const empty = listTexts(translation).filter(([, text]) => !text.trim());
    expect(empty).toEqual([]);
  });
});

test.each([
  ["vi", "Kịch bản chưa đặt tên - Cinemint"],
  ["en", "Untitled screenplay - Cinemint"],
] as const)("the window title is translated to %s", (language, expected) => {
  const { t } = createTranslations(language);
  const title = t("window.title", { name: t("screenplay.untitled") });
  expect(title).toBe(expected);
});

test("a name appears in the title exactly as written", () => {
  const { t } = createTranslations("vi");
  const name = "Mẹ & <Con>";
  expect(t("window.title", { name })).toBe("Mẹ & <Con> - Cinemint");
});
