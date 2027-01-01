import { expect, test } from "vitest";

import { wordPieces } from "./word-pieces";

/** The pieces as text, with "|" where a word is cut. */
const split = (text: string, charactersPerLine: number) =>
  wordPieces(text, charactersPerLine).map(
    ({ from, to, isCut }) => text.slice(from, to) + (isCut ? "|" : ""),
  );

test("only spaces, tabs and line breaks separate words", () => {
  expect(split("  Lan-Mai – đi…\n\tchậm—rãi ", 10)).toEqual([
    "Lan-Mai",
    "–",
    "đi…",
    "chậm—rãi",
  ]);
  // Both of these are spaces that hold their words together.
  expect(split("10\u00a0giờ 5\u202fphút", 10)).toEqual([
    "10\u00a0giờ",
    "5\u202fphút",
  ]);
  expect(split("", 10)).toEqual([]);
});

test("a word is cut only when it is longer than the line", () => {
  expect(split("abcde", 5)).toEqual(["abcde"]);
  expect(split("x abcdef", 5)).toEqual(["x", "abcde|", "f"]);
  expect(split("ab-cd-ef-gh", 4)).toEqual(["ab-c|", "d-ef|", "-gh"]);
});

test.each(["NFC", "NFD"] as const)(
  "accents stay with their letter in %s",
  (form) => {
    const text = "Nghiêngệếữ".normalize(form);
    expect(split(text, 4).map((piece) => piece.normalize("NFC"))).toEqual([
      "Nghi|",
      "êngệ|",
      "ếữ",
    ]);
    expect(split(text, 10)).toEqual([text]);
  },
);
