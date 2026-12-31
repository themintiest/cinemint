import { expect, test } from "vitest";

import { findEnclosingParentheses } from "./parentheses";

test.each([
  ["(nói khẽ)", "nói khẽ"],
  ["(nói khẽ)".normalize("NFD"), "nói khẽ".normalize("NFD")],
  ["((nói khẽ))", "(nói khẽ)"],
  ["(nhìn (Lan))", "nhìn (Lan)"],
  ["()", ""],
  // The spaces outside were typed by the writer and stay.
  [" (nói khẽ)\n", " nói khẽ\n"],
])("%j without its parentheses is %j", (text, expected) => {
  const found = findEnclosingParentheses(text);
  if (!found) throw new Error("no parentheses found");
  expect(
    text.slice(0, found.open) +
      text.slice(found.open + 1, found.close) +
      text.slice(found.close + 1),
  ).toBe(expected);
});

test.each([
  "",
  "   ",
  "(",
  ")",
  ")(",
  "nói khẽ",
  "(nói khẽ",
  "nói khẽ)",
  "(nói) khẽ",
  "(nói) rồi (khẽ)",
  "(nói (khẽ)",
  "(nói) khẽ)",
])("%j has no parentheses around it", (text) => {
  expect(findEnclosingParentheses(text)).toBeNull();
});
