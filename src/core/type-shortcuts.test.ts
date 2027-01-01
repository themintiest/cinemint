import { describe, expect, test } from "vitest";

import { FIXED_SHORTCUTS, type KeyboardPlatform } from "./shortcuts";
import {
  DEFAULT_TYPE_SHORTCUTS,
  problemOfTypeShortcut,
  TYPES_WITH_SHORTCUT,
  validTypeShortcuts,
  withModifier,
} from "./type-shortcuts";

const DEFAULTS = DEFAULT_TYPE_SHORTCUTS;
const PLATFORMS: KeyboardPlatform[] = ["windows", "macos"];
const LETTERS = "abcdefghijklmnopqrstuvwxyz";

const problem = (key: string, platform: KeyboardPlatform = "windows") =>
  problemOfTypeShortcut("sceneHeading", key, DEFAULTS, platform);

test("five types have a letter", () => {
  expect(DEFAULTS).toEqual({
    sceneHeading: "e",
    subheader: "l",
    transition: "t",
    special: "k",
    shot: "g",
  });
});

test("the modifier is the one of the system", () => {
  expect(withModifier("e", "windows")).toBe("Ctrl-e");
  expect(withModifier("1", "macos")).toBe("Cmd-1");
});

describe.each(PLATFORMS)("on %s", (platform) => {
  test("the defaults are allowed", () => {
    for (const type of TYPES_WITH_SHORTCUT) {
      expect(
        problemOfTypeShortcut(type, DEFAULTS[type], DEFAULTS, platform),
      ).toBeNull();
    }
  });

  test("every digit is free, and every letter that nothing else uses", () => {
    const taken = platform === "macos" ? "abcfhimnoqsuvwxz" : "abcfinosuvxz";
    const free = [...LETTERS, ..."0123456789"].filter((key) => {
      const reason = problem(key, platform)?.reason;
      return reason === undefined || reason === "usedByType";
    });
    expect(free.join("")).toBe(
      [...LETTERS].filter((key) => !taken.includes(key)).join("") +
        "0123456789",
    );
  });

  test("no key with Ctrl or Cmd alone of a fixed shortcut is allowed", () => {
    for (const shortcut of Object.values(FIXED_SHORTCUTS[platform]).flat()) {
      const parts = shortcut.split("-");
      if (parts.length === 2) {
        expect(problem(parts[1] ?? "", platform)).not.toBeNull();
      }
    }
  });
});

test.each([
  ["s", { reason: "usedByCommand", command: "save" }],
  ["z", { reason: "usedByCommand", command: "undo" }],
  ["l", { reason: "usedByType", type: "subheader" }],
  ["b", { reason: "keptForApp" }],
  ["f", { reason: "keptForApp" }],
  ["c", { reason: "usedBySystem" }],
])("%s is refused with its reason", (key, expected) => {
  expect(problem(key)).toEqual(expected);
});

test.each(["", ",", "E", "ee", "é", "đ", "F1", " ", "-", "１"])(
  "%j is not a letter or digit",
  (key) => {
    expect(problem(key)).toEqual({ reason: "notLetterOrDigit" });
  },
);

test.each(["q", "w", "h", "m"])("only macOS itself uses %s", (key) => {
  expect(problem(key, "macos")).toEqual({ reason: "usedBySystem" });
  expect(problem(key, "windows")).toBeNull();
});

test("a type can keep its own key, and take one that another type gave up", () => {
  const current = { ...DEFAULTS, subheader: "1" };
  expect(
    problemOfTypeShortcut("subheader", "1", current, "windows"),
  ).toBeNull();
  expect(
    problemOfTypeShortcut("sceneHeading", "l", current, "windows"),
  ).toBeNull();
  expect(problemOfTypeShortcut("shot", "1", current, "windows")).toEqual({
    reason: "usedByType",
    type: "subheader",
  });
});

describe("stored shortcuts", () => {
  test.each([
    ["nothing stored", {}, {}],
    [
      "valid keys",
      { sceneHeading: "1", shot: "j" },
      { sceneHeading: "1", shot: "j" },
    ],
    [
      "two types that swapped",
      { sceneHeading: "l", subheader: "e" },
      { sceneHeading: "l", subheader: "e" },
    ],
    [
      "bad values beside a good one",
      {
        sceneHeading: 1,
        subheader: "s",
        transition: null,
        special: "9",
        shot: "J",
      },
      { special: "9" },
    ],
    ["a type without a shortcut", { action: "j", shot: "j" }, { shot: "j" }],
    ["the default of another type", { sceneHeading: "l" }, {}],
    [
      "one key twice: the first type keeps it",
      { shot: "1", subheader: "1" },
      { subheader: "1" },
    ],
    [
      "one key for all",
      {
        sceneHeading: "1",
        subheader: "1",
        transition: "1",
        special: "1",
        shot: "1",
      },
      { sceneHeading: "1" },
    ],
    [
      "a duplicate whose default another type has taken",
      { sceneHeading: "1", subheader: "1", shot: "l", special: "g" },
      { sceneHeading: "1" },
    ],
    [
      "a key whose default owner has a bad value",
      { sceneHeading: "l", subheader: "?" },
      {},
    ],
  ])("%s", (_name, stored, expected) => {
    expect(validTypeShortcuts(stored, "windows")).toEqual({
      ...DEFAULTS,
      ...expected,
    });
  });

  test("a key that only macOS uses falls back there", () => {
    const stored = { shot: "m" };
    expect(validTypeShortcuts(stored, "macos")).toEqual(DEFAULTS);
    expect(validTypeShortcuts(stored, "windows").shot).toBe("m");
  });
});
