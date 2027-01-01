import { describe, expect, test } from "vitest";

import { ELEMENT_TYPES } from "./element-types";
import { KEY_RULES } from "./enter-and-tab";
import { splitElement } from "./split-element";

describe.each(ELEMENT_TYPES)("a split of %s", (type) => {
  test("in the middle keeps the type, and the first part keeps the ID", () => {
    expect(splitElement({ id: "old", type }, "middle", "new")).toEqual([
      { id: "old", type },
      { id: "new", type },
    ]);
  });

  test("at the end starts a line of the type in the Enter column", () => {
    expect(splitElement({ id: "old", type }, "end", "new")).toEqual([
      { id: "old", type },
      { id: "new", type: KEY_RULES[type].enter },
    ]);
  });

  test("at the start leaves the ID with the text", () => {
    const above = type === "sceneHeading" ? "action" : type;
    expect(splitElement({ id: "old", type }, "start", "new")).toEqual([
      { id: "new", type: above },
      { id: "old", type },
    ]);
  });
});

test.each(["start", "middle", "end"] as const)(
  "at the %s, the page break stays on the first part and both are centered",
  (place) => {
    const [first, second] = splitElement(
      { id: "old", type: "action", centered: true, pageBreakBefore: true },
      place,
      "new",
    );
    expect(first).toMatchObject({ centered: true, pageBreakBefore: true });
    expect(second.centered).toBe(true);
    expect(second).not.toHaveProperty("pageBreakBefore");
  },
);
