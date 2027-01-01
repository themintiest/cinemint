import { describe, expect, test } from "vitest";

import { ELEMENT_TYPES } from "./element-types";
import { joinElements } from "./join-elements";
import type { ElementValues } from "./screenplay";

const join = (
  earlier: ElementValues,
  later: ElementValues,
  { earlierIsEmpty = false, laterIsEmpty = false } = {},
) =>
  joinElements(
    { values: earlier, isEmpty: earlierIsEmpty },
    { values: later, isEmpty: laterIsEmpty },
  );

describe.each(ELEMENT_TYPES)("joining %s with the element below", (type) => {
  const earlier: ElementValues = { id: "1", type };
  const later: ElementValues = { id: "2", type: "shot" };

  test("the earlier one survives when both have text", () => {
    expect(join(earlier, later)).toEqual(earlier);
  });

  test("the one with text survives when the other is empty", () => {
    expect(join(earlier, later, { laterIsEmpty: true })).toEqual(earlier);
    expect(join(earlier, later, { earlierIsEmpty: true })).toEqual(later);
    expect(join(later, earlier, { earlierIsEmpty: true })).toEqual(earlier);
  });

  test("the earlier one survives when both are empty", () => {
    const empty = { earlierIsEmpty: true, laterIsEmpty: true };
    expect(join(earlier, later, empty)).toEqual(earlier);
  });
});

test.each([
  ["both have text", {}, true],
  ["the later one is empty", { laterIsEmpty: true }, true],
  ["the earlier one is empty", { earlierIsEmpty: true }, false],
])("`centered` comes from the survivor: %s", (_name, empty, isEarlier) => {
  const centered: ElementValues = { id: "1", type: "action", centered: true };
  const plain: ElementValues = { id: "2", type: "action" };
  expect(join(centered, plain, empty).centered).toBe(
    isEarlier ? true : undefined,
  );
  expect(join(plain, centered, empty).centered).toBe(
    isEarlier ? undefined : true,
  );
});

test.each([
  ["both have text", {}, false],
  ["the later one is empty", { laterIsEmpty: true }, false],
  ["the earlier one is empty", { earlierIsEmpty: true }, true],
  ["both are empty", { earlierIsEmpty: true, laterIsEmpty: true }, true],
])(
  "the earlier page break stays, the later one only below an empty line: %s",
  (_name, empty, keepsLater) => {
    const broken: ElementValues = {
      id: "1",
      type: "action",
      pageBreakBefore: true,
    };
    const plain: ElementValues = { id: "2", type: "sceneHeading" };
    expect(join(broken, plain, empty).pageBreakBefore).toBe(true);
    expect(join(plain, broken, empty).pageBreakBefore).toBe(
      keepsLater ? true : undefined,
    );
  },
);
