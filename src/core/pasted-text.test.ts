import { expect, test } from "vitest";

import { pastedElementText, pastedLines } from "./pasted-text";

test.each([
  ["Mưa to.", ["Mưa to."]],
  ["  hai  dấu cách ", ["  hai  dấu cách "]],
  [" ", [" "]],
  ["", []],
  ["\n", []],
  ["một\nhai", ["một", "hai"]],
  ["một\r\nhai\rba", ["một", "hai", "ba"]],
  ["một\vhai\fba", ["một", "hai", "ba"]],
  ["một\u2028hai\u2029ba\u0085bốn", ["một", "hai", "ba", "bốn"]],
  // A whole line that was copied with its end is still one line.
  ["Mưa to.\r\n", ["Mưa to."]],
  ["một\n\nhai\n \u00a0\nba\n", ["một", "hai", "ba"]],
])("the lines of %j are %j", (text, lines) => {
  expect(pastedLines(text)).toEqual(lines);
});

test("pasted text is in NFC", () => {
  const text = "Đường về Huế\nTiếng sấm";
  expect(pastedLines(text.normalize("NFD"))).toEqual(
    text.normalize("NFC").split("\n"),
  );
});

test("a Parenthetical stores pasted text without its parentheses", () => {
  expect(pastedElementText("parenthetical", "(nói khẽ)")).toBe("nói khẽ");
  expect(pastedElementText("parenthetical", " ((a) b) ")).toBe(" (a) b ");
  expect(pastedElementText("parenthetical", "(a) và (b)")).toBe("(a) và (b)");
  expect(pastedElementText("dialogue", "(nói khẽ)")).toBe("(nói khẽ)");
});
