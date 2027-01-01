import { expect, test } from "vitest";

import { FIXED_SHORTCUTS, TYPE_SHORTCUTS } from "./shortcuts";

test("five types have a letter", () => {
  expect(TYPE_SHORTCUTS).toEqual({
    sceneHeading: "e",
    subheader: "l",
    transition: "t",
    special: "k",
    shot: "g",
  });
});

test("no letter is used twice, or by a shortcut of the app or the system", () => {
  const letters = Object.values(TYPE_SHORTCUTS);
  const fixed = Object.values(FIXED_SHORTCUTS)
    .flatMap((shortcuts) => Object.values(shortcuts).flat())
    .map((key) => key.split("-").at(-1));
  // New, Open, Save, Find, the formatting, and cut, copy, paste, select all.
  // On macOS also Hide, Minimize, Quit and Close.
  const taken = new Set([...fixed, ..."nosfbiuxcvahmqw"]);
  expect(new Set(letters).size).toBe(letters.length);
  expect(letters.filter((letter) => taken.has(letter))).toEqual([]);
});
