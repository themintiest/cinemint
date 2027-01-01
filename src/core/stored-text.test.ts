import { expect, test } from "vitest";

import { storedText } from "./stored-text";

test.each([
  ["Mưa Đêm ở Huế".normalize("NFD"), "Mưa Đêm ở Huế".normalize("NFC")],
  ["Hu\u202fế", "Huế"],
  // Removing the space brings the letter and its accent together.
  ["e\u202f\u0301", "é"],
  ["một\nhai  ba\u00a0", "một\nhai  ba\u00a0"],
])("%j is stored as %j", (text, expected) => {
  expect(storedText(text)).toBe(expected);
});
