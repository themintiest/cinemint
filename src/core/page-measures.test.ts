import { describe, expect, test } from "vitest";

import { ELEMENT_TYPES } from "./element-types";
import { charactersPerLine, linesPerPage } from "./page-measures";
import {
  characterWidthEm,
  DEFAULT_PAGE_STYLE,
  type PageSize,
} from "./page-style";

const style = (
  pageSize: PageSize,
  fontSizePt: number,
  fontFamily?: string,
) => ({
  ...DEFAULT_PAGE_STYLE,
  pageSize,
  fontSizePt,
  fontFamily: fontFamily ?? DEFAULT_PAGE_STYLE.fontFamily,
});

// "Courier Prime" stands for any font without its own entry.
describe.each(["Courier New", "Cinemint Mono", "Courier Prime"])(
  "%s",
  (font) => {
    test.each([
      // paper, size, characters per Action line, lines per page
      ["Letter", 11, 65, 58],
      ["Letter", 12, 60, 54],
      ["Letter", 14, 51, 46],
      ["A4", 12, 57, 58],
    ] as const)(
      "%s at %dpt has %d characters per Action line and %d lines per page",
      (paper, size, characters, lines) => {
        const page = style(paper, size, font);
        expect(charactersPerLine("action", page)).toBe(characters);
        expect(linesPerPage(page)).toBe(lines);
      },
    );

    test("Dialogue and Parenthetical are the same on both papers", () => {
      for (const paper of ["A4", "Letter"] as const) {
        const page = style(paper, 12, font);
        expect(charactersPerLine("dialogue", page)).toBe(35);
        expect(charactersPerLine("parenthetical", page)).toBe(25);
      }
    });
  },
);

test("without rounding, the exact widths would give different lines", () => {
  const exact = (font: string) =>
    Math.floor((3.5 * 72) / (12 * characterWidthEm(font)));
  expect(exact("Courier New")).toBe(34);
  expect(exact("Cinemint Mono")).toBe(35);
});

test("a whole number of characters is never one short", () => {
  // 3.5 inches hold 420 / size characters, which is whole for these sizes.
  for (const size of [6, 7, 10, 10.5, 12, 14, 15, 17.5, 20, 21, 28, 30]) {
    expect(charactersPerLine("dialogue", style("A4", size))).toBe(420 / size);
  }
});

test("every element that ends at the margin has the same right edge", () => {
  const page = style("Letter", 12);
  const counts = Object.fromEntries(
    ELEMENT_TYPES.map((type) => [type, charactersPerLine(type, page)]),
  );
  expect(counts).toEqual({
    sceneHeading: 60,
    action: 60,
    character: 38,
    parenthetical: 25,
    dialogue: 35,
    transition: 60,
    subheader: 60,
    special: 60,
    shot: 60,
  });
});
