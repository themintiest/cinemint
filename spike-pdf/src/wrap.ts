import type { ElementCells, Cell } from "./cells.ts";
import {
  charactersPerLine,
  lineColumn,
  type Column,
  type PageGeometry,
} from "./page-geometry.ts";
import type { Mark } from "./screenplay.ts";

export interface Span {
  text: string;
  marks: Mark[];
}

/** Text at a fixed place: `row` counts lines from the top of its block or page. */
export interface PlacedText {
  row: number;
  xUnits: number;
  characterCount: number;
  spans: Span[];
}

/**
 * A line of an element. The range `start` to `end` is in UTF-16 units of the
 * element's NFC text. The ranges of an element's lines join up without gaps, so a
 * space or "\n" where a line breaks belongs to the line before it.
 */
export interface Line extends PlacedText {
  elementId: string;
  start: number;
  end: number;
}

export function placeText(
  cells: Cell[],
  row: number,
  column: Column,
  page: PageGeometry,
): PlacedText {
  const spans: Span[] = [];
  for (const { text, marks } of cells) {
    const last = spans.at(-1);
    if (last && last.marks.join() === marks.join()) last.text += text;
    else spans.push({ text, marks });
  }
  const freeUnits = column.widthUnits - cells.length * page.characterWidthUnits;
  return {
    row,
    xUnits: column.xUnits + (column.align === "right" ? freeUnits : 0),
    characterCount: cells.length,
    spans,
  };
}

export function wrapElement(
  elementId: string,
  { cells, textLength }: ElementCells,
  firstRow: number,
  column: Column,
  page: PageGeometry,
): Line[] {
  const broken = breakLines(cells, (lineIndex) =>
    charactersPerLine(lineColumn(column, lineIndex), page),
  );
  return broken.map(({ from, to }, index) => {
    const next = broken[index + 1];
    return {
      ...placeText(
        cells.slice(from, to),
        firstRow + index,
        lineColumn(column, index),
        page,
      ),
      elementId,
      start: index === 0 ? 0 : (cells[from]?.sourceStart ?? textLength),
      end: next ? (cells[next.from]?.sourceStart ?? textLength) : textLength,
    };
  });
}

interface CellRange {
  from: number;
  to: number;
}

// Breaks only at a space. Browsers also break after a hyphen, so the editor has to be
// told not to. A word longer than the line starts on a new line and is cut where the
// line is full.
function breakLines(
  cells: Cell[],
  limitOf: (lineIndex: number) => number,
): CellRange[] {
  const isSpace = (index: number): boolean => cells[index]?.text === " ";
  const withoutSpacesAtEnd = (from: number, to: number): CellRange => {
    while (to > from && isSpace(to - 1)) to -= 1;
    return { from, to };
  };

  const lines: CellRange[] = [];
  let from = 0;
  while (true) {
    const newline = cells.findIndex(
      (cell, index) => index >= from && cell.text === "\n",
    );
    const paragraphEnd = newline === -1 ? cells.length : newline;
    while (true) {
      const limit = limitOf(lines.length);
      if (limit < 1)
        throw new Error("The column is narrower than one character.");
      const rest = withoutSpacesAtEnd(from, paragraphEnd);
      if (rest.to - from <= limit) {
        lines.push(rest);
        break;
      }
      let space = from + limit;
      while (space > from && !isSpace(space)) space -= 1;
      const beforeSpace = withoutSpacesAtEnd(from, space);
      if (beforeSpace.to > from) {
        lines.push(beforeSpace);
        from = space;
        while (isSpace(from)) from += 1;
      } else {
        lines.push({ from, to: from + limit });
        from += limit;
      }
    }
    if (newline === -1) return lines;
    from = newline + 1;
  }
}
