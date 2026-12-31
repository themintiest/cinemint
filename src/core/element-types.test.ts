import { expect, test } from "vitest";

import { ELEMENT_STYLES, ELEMENT_TYPES, isElementType } from "./element-types";

test("there are nine types, in the order of the menu", () => {
  expect(ELEMENT_TYPES).toEqual([
    "sceneHeading",
    "action",
    "character",
    "parenthetical",
    "dialogue",
    "transition",
    "subheader",
    "special",
    "shot",
  ]);
});

test.each([
  // type, capitals, bold, shows formatting
  ["sceneHeading", true, true, false],
  ["subheader", true, true, false],
  ["character", true, false, false],
  ["transition", true, false, false],
  ["special", true, false, true],
  ["shot", true, false, true],
  ["action", false, false, true],
  ["parenthetical", false, false, true],
  ["dialogue", false, false, true],
] as const)("%s has its style", (type, capitals, bold, showsFormatting) => {
  expect(ELEMENT_STYLES[type]).toMatchObject({
    capitals,
    bold,
    showsFormatting,
  });
});

test.each([
  // type, start, width, blank lines before, alignment
  ["sceneHeading", 1.5, "toRightMargin", 1, "left"],
  ["action", 1.5, "toRightMargin", 1, "left"],
  ["character", 3.7, "toRightMargin", 1, "left"],
  ["parenthetical", 3.1, 2.5, 0, "left"],
  ["dialogue", 2.5, 3.5, 0, "left"],
  ["transition", 1.5, "toRightMargin", 1, "right"],
  ["subheader", 1.5, "toRightMargin", 1, "left"],
  ["special", 1.5, "toRightMargin", 1, "left"],
  ["shot", 1.5, "toRightMargin", 1, "left"],
] as const)(
  "%s has its position",
  (type, startInches, widthInches, blankLinesBefore, align) => {
    expect(ELEMENT_STYLES[type]).toMatchObject({
      startInches,
      widthInches,
      blankLinesBefore,
      align,
    });
  },
);

test("only a Parenthetical has parentheses and only an Action is centered", () => {
  const typesWith = (rule: "parentheses" | "canBeCentered") =>
    ELEMENT_TYPES.filter((type) => ELEMENT_STYLES[type][rule]);
  expect(typesWith("parentheses")).toEqual(["parenthetical"]);
  expect(typesWith("canBeCentered")).toEqual(["action"]);
});

test.each([
  ["shot", true],
  ["Shot", false],
  ["toString", false],
  [null, false],
])("%j is an element type: %s", (value, expected) => {
  expect(isElementType(value)).toBe(expected);
});
