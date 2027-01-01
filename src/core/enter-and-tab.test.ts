import { expect, test } from "vitest";

import { ELEMENT_TYPES } from "./element-types";
import { KEY_RULES, typeAfterEnterOnEmpty } from "./enter-and-tab";

const rows = [
  // type, Enter, Enter on an empty line, Tab, Shift+Enter breaks the line
  ["sceneHeading", "action", "action", "action", false],
  ["action", "action", "action", "character", true],
  ["character", "dialogue", "action", "transition", false],
  ["dialogue", "character", "character", "parenthetical", true],
  ["parenthetical", "dialogue", "dialogue", "dialogue", false],
  ["transition", "sceneHeading", "sceneHeading", "sceneHeading", false],
  ["subheader", "action", "action", "character", false],
  ["shot", "action", "action", "character", false],
  ["special", "action", "action", "character", false],
] as const;

test.each(rows)(
  "%s has its keys",
  (type, enter, enterOnEmpty, tab, shiftEnterBreaksLine) => {
    expect(KEY_RULES[type]).toMatchObject({ enter, tab, shiftEnterBreaksLine });
    expect(typeAfterEnterOnEmpty(type)).toBe(enterOnEmpty);
  },
);

test("the rows above cover every type", () => {
  expect(rows.map(([type]) => type).sort()).toEqual([...ELEMENT_TYPES].sort());
});
