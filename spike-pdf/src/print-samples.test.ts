import assert from "node:assert/strict";
import { test } from "node:test";
import { pageGeometry } from "./page-geometry.ts";
import type { Page } from "./paginate.ts";
import { fontStyles, printFonts } from "./print-fonts.ts";
import {
  dualDialogueBlock,
  dualDialoguePage,
  fontPage,
  ordinaryPage,
} from "./print-samples.ts";
import { inches } from "./units.ts";
import type { PlacedText } from "./wrap.ts";

const a4 = pageGeometry("A4", 12, 0.6);
const textOf = (text: PlacedText): string =>
  text.spans.map((span) => span.text).join("");
const everything = (page: Page): PlacedText[] => [
  ...page.lines,
  ...page.marginTexts,
];

test("Ạ stands directly above Ẩ, Ẳ, Ể and Ổ in the wrapped heading of every style", () => {
  const { lines } = fontPage("Courier New", a4);
  for (const { name } of fontStyles) {
    const heading = lines.filter((line) => line.elementId === `${name}-0`);
    assert.equal(heading.length, 2);
    const [above = "", below = ""] = heading.map(textOf);
    for (const letter of "ẨẲỂỔ") {
      const column = below.indexOf(letter);
      assert.notEqual(column, -1, letter);
      assert.equal(above[column], "Ạ", `above ${letter}`);
    }
  }
});

test("every font page has the same text at the same places, apart from its labels", () => {
  const withoutLabels = (family: string): unknown => {
    const page = fontPage(family, a4);
    return everything(page).filter((text) => !textOf(text).includes(family));
  };
  const expected = withoutLabels("Courier New");
  for (const { family } of printFonts)
    assert.deepEqual(withoutLabels(family), expected);
});

test("each part of a font page has only the style on its label", () => {
  const page = fontPage("Cousine", a4);
  const numbers = page.marginTexts.filter((text) => /^\d/.test(textOf(text)));
  assert.equal(numbers.length, 8);
  for (const [index, { name, marks }] of fontStyles.entries()) {
    const part = [
      ...page.lines.filter((line) => line.elementId.startsWith(`${name}-`)),
      ...numbers.filter((text) => textOf(text) === String(index + 1)),
    ];
    assert.ok(part.length > 2);
    for (const text of part)
      for (const span of text.spans) assert.deepEqual(span.marks, marks);
  }
});

test("no two texts on a page share a place, and all stay on the paper", () => {
  const pages = [
    fontPage("Courier New", a4),
    ordinaryPage("Courier New", a4),
    dualDialoguePage("Courier New", a4),
  ];
  for (const page of pages) {
    const rows = Map.groupBy(everything(page), (text) => text.row);
    for (const texts of rows.values()) {
      const sorted = texts.toSorted((a, b) => a.xUnits - b.xUnits);
      let end = 0;
      for (const text of sorted) {
        assert.ok(text.xUnits >= end, textOf(text));
        end = text.xUnits + text.characterCount * a4.characterWidthUnits;
      }
      assert.ok(end <= a4.widthUnits);
    }
  }
});

test("the margin mark stands beside a three-digit number and a full line", () => {
  const page = dualDialoguePage("Courier New", a4);
  const marks = page.marginTexts.filter((text) => textOf(text) === "*");
  assert.equal(marks.length, 1);
  const row = everything(page).filter((text) => text.row === marks[0]?.row);
  assert.equal(row.filter((text) => textOf(text) === "128").length, 2);
  assert.ok(row.some((text) => text.characterCount === 57));
});

test("the two speeches share rows", () => {
  const block = dualDialogueBlock(a4);
  assert.ok(block.rowCount < block.lines.length);
  assert.equal(block.lines.filter((line) => line.row === 0).length, 2);
});

test("the ordinary page shows the full width of Dialogue and Parenthetical", () => {
  const { lines } = ordinaryPage("Courier New", a4);
  const longest = (x: number): number =>
    Math.max(
      ...lines
        .filter((line) => line.xUnits === inches(x))
        .map((line) => line.characterCount),
    );
  assert.equal(longest(2.5), 35);
  assert.equal(longest(3.1), 25);
});
