import { expect, test } from "vitest";

import { suggestedFileName } from "./suggested-file-name";

test.each([
  ["Mưa Đêm ở Huế", "Mưa Đêm ở Huế"],
  ["Mưa Đêm ở Huế".normalize("NFD"), "Mưa Đêm ở Huế"],
  ['a<b>c:d"e/f\\g|h?i*j', "a b c d e f g h i j"],
  ["Một\nHai", "Một Hai"],
  ["Ai?", "Ai"],
  ["?Ai", "Ai"],
  ["Rồi sao... ", "Rồi sao"],
  ["Tập 1. Mưa", "Tập 1. Mưa"],
  ["CON", "CON_"],
  ["nul.cũ", "nul_.cũ"],
  ["com1", "com1_"],
  ["LPT²", "LPT²_"],
  ["Con đường", "Con đường"],
  ["Console", "Console"],
  ["...", ""],
  ["", ""],
])("%j gives %j", (text, expected) => {
  expect(suggestedFileName(text)).toBe(expected.normalize("NFC"));
});
