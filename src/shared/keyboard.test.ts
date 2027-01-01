import { expect, test } from "vitest";

import { isShortcut, letterOrDigit } from "./keyboard";

const press = (key: string, held = "", code = "") => ({
  key,
  code,
  altKey: held.includes("Alt"),
  ctrlKey: held.includes("Ctrl"),
  metaKey: held.includes("Cmd"),
  shiftKey: held.includes("Shift"),
});

test.each([
  ["Ctrl-s", press("s", "Ctrl"), true],
  ["Ctrl-s with Caps Lock", press("S", "Ctrl"), true],
  ["Ctrl-s", press("S", "Ctrl Shift"), false],
  ["Ctrl-s", press("s"), false],
  ["Ctrl-s", press("s", "Cmd"), false],
  ["Ctrl-s with AltGr", press("ś", "Ctrl Alt", "KeyS"), false],
  ["Ctrl-s on a Russian keyboard", press("ы", "Ctrl", "KeyS"), true],
  // The letter counts, not its place: on Dvorak, KeyS types an o.
  ["Ctrl-s on a Dvorak keyboard", press("o", "Ctrl", "KeyS"), false],
  ["Ctrl-Shift-s", press("S", "Ctrl Shift"), true],
  ["Ctrl-Shift-s with Caps Lock", press("s", "Ctrl Shift"), true],
  ["Ctrl-Shift-s", press("s", "Ctrl"), false],
  ["Cmd-s", press("s", "Cmd"), true],
  ["F12", press("F12"), true],
  ["F12", press("F12", "Shift"), false],
])("%s: %j", (name, event, expected) => {
  const shortcut = name.split(" ")[0] ?? "";
  expect(isShortcut(event, shortcut)).toBe(expected);
});

test.each([
  ["a letter", "e", 69, "e"],
  ["a letter with Caps Lock", "E", 69, "e"],
  ["a digit", "1", 49, "1"],
  ["a digit of the number pad", "1", 97, "1"],
  // The letter counts, not its place.
  ["a letter on a Dvorak keyboard", "o", 83, "o"],
  ["a letter on a Russian keyboard", "ы", 83, "s"],
  ["the digit row of a French keyboard", "&", 49, "1"],
  ["the digit row of a Vietnamese keyboard", "ă", 49, "1"],
  ["a comma", ",", 188, null],
  ["a space", " ", 32, null],
  ["a function key", "F1", 112, null],
  // Has the code of a letter or digit in another table.
  ["an accent waiting for its letter", "Dead", 53, null],
  ["a key that an input method took", "Process", 229, null],
])("%s", (_name, key, keyCode, expected) => {
  expect(letterOrDigit({ key, keyCode })).toBe(expected);
});
