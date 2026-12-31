import { expect, test } from "vitest";

import { newId } from "./new-id";
import { blankElements } from "./screenplay";

test("an ID is a random UUID", () => {
  const ids = Array.from({ length: 1000 }, newId);
  for (const id of ids) {
    expect(id).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    );
  }
  expect(new Set(ids).size).toBe(ids.length);
});

test("a blank screenplay holds one empty Scene Heading", () => {
  const elements = blankElements();
  expect(elements).toEqual([
    { id: elements[0]?.id, type: "sceneHeading", content: [] },
  ]);
  expect(blankElements()[0]?.id).not.toBe(elements[0]?.id);
});
