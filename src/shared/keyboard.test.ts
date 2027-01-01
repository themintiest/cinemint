import { expect, test } from "vitest";

import { isShortcut } from "./keyboard";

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
