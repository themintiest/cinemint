import { expect, test } from "vitest";

import { repairedElements } from "./repaired-elements";
import type { ScreenplayElement } from "./screenplay";

const element = (
  id: string,
  rest: Partial<ScreenplayElement> = {},
): ScreenplayElement => ({ id, type: "action", content: [], ...rest });

test("an element list without a problem stays as it is", () => {
  const elements = [
    element("1", { type: "sceneHeading", content: [{ text: "NỘI. BẾP" }] }),
    element("2", {
      content: [
        { text: "Mưa\n\nto " },
        { text: "lắm", marks: ["underline", "strikethrough"] },
      ],
      centered: true,
      pageBreakBefore: true,
    }),
    element("3"),
  ];
  expect(repairedElements(elements)).toEqual(elements);
});

test("an empty list becomes one empty Scene Heading", () => {
  expect(repairedElements([])).toEqual([
    { id: expect.any(String) as string, type: "sceneHeading", content: [] },
  ]);
});

test("of several elements with one ID, the first keeps it", () => {
  const ids = repairedElements([
    element("1"),
    element("2"),
    element("1"),
    element("1"),
  ]).map(({ id }) => id);
  expect(ids.slice(0, 2)).toEqual(["1", "2"]);
  expect(new Set(ids).size).toBe(4);
});

test("text becomes NFC, also across two runs, and the input stays as it is", () => {
  const elements = [
    element("1", {
      content: [
        { text: "Mưa Đêm ở Hue\u0302".normalize("NFD") },
        { text: "\u202f", marks: ["bold"] },
        { text: "\u0301" },
        { text: "", marks: ["italic"] },
      ],
    }),
  ];
  const before = structuredClone(elements);
  expect(repairedElements(elements)[0]?.content).toEqual([
    { text: "Mưa Đêm ở Huế".normalize("NFC") },
  ]);
  expect(elements).toEqual(before);
});

test("runs with the same formatting become one", () => {
  const content = repairedElements([
    element("1", {
      content: [
        { text: "a", marks: ["bold", "italic", "bold"] },
        { text: "b", marks: ["italic", "bold"] },
        { text: "c", marks: [] },
        { text: "d" },
      ],
    }),
  ])[0]?.content;
  expect(content).toEqual([
    { text: "ab", marks: ["bold", "italic"] },
    { text: "cd" },
  ]);
});

test("only an Action stays centered", () => {
  expect(
    repairedElements([
      element("1", { centered: true }),
      element("2", { type: "dialogue", centered: true }),
      element("3", { centered: false, pageBreakBefore: false }),
    ]),
  ).toEqual([
    element("1", { centered: true }),
    element("2", { type: "dialogue" }),
    element("3"),
  ]);
});

test("every line break becomes the one that the file stores", () => {
  const content = [{ text: "một\r\nhai\rba\n\nbốn" }];
  expect(repairedElements([element("1", { content })])[0]?.content).toEqual([
    { text: "một\nhai\nba\n\nbốn" },
  ]);
});
