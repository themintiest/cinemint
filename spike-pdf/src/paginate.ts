import type { Block } from "./blocks.ts";
import type { Line, PlacedText } from "./wrap.ts";

export interface Page {
  /** Text, not the index of the page: a locked page can be "21A". */
  number: string;
  showNumber: boolean;
  /** The first line says where in the screenplay the page starts. */
  lines: Line[];
  marginTexts: PlacedText[];
}

export type PageNumbering = (
  index: number,
) => Pick<Page, "number" | "showNumber">;

export const countFromOne: PageNumbering = (index) => ({
  number: String(index + 1),
  showNumber: index > 0,
});

/**
 * Fills pages from the top. A block that does not fit is cut at the last row of the
 * page. The page-break rules of spec 6.3 are not here yet; they belong in this function.
 *
 * Only `blankRowsBefore` is dropped at the top of a page. Blank lines inside an element
 * and empty elements stay, but empty elements at the end never start a page. An element
 * with only spaces or line breaks is empty too.
 */
export function paginate(
  blocks: Block[],
  linesPerPage: number,
  numbering: PageNumbering = countFromOne,
): Page[] {
  const pages: Page[] = [];
  let nextRow = linesPerPage;
  let rowsLeft = rowsUntilLastText(blocks);

  for (const block of blocks) {
    const atTop = pages.length === 0 || nextRow >= linesPerPage;
    if (!atTop) nextRow += block.blankRowsBefore;

    let page = pages.at(-1);
    for (let row = 0; row < block.rowCount; row += 1) {
      if (page === undefined || nextRow >= linesPerPage) {
        if (page !== undefined && rowsLeft <= 0) return pages;
        page = { ...numbering(pages.length), lines: [], marginTexts: [] };
        pages.push(page);
        nextRow = 0;
      }
      const pageRow = nextRow;
      const onThisRow = (text: PlacedText): boolean => text.row === row;
      page.lines.push(
        ...block.lines.filter(onThisRow).map((l) => ({ ...l, row: pageRow })),
      );
      page.marginTexts.push(
        ...block.marginTexts
          .filter(onThisRow)
          .map((text) => ({ ...text, row: pageRow })),
      );
      nextRow += 1;
      rowsLeft -= 1;
    }
  }
  return pages;
}

/** Counts the rows of all blocks up to the end of the last element that has text. */
function rowsUntilLastText(blocks: Block[]): number {
  // A blank last line still counts when its element has text elsewhere.
  const elementsWithText = new Set(
    blocks
      .flatMap((block) => block.lines)
      .filter((line) => line.characterCount > 0)
      .map((line) => line.elementId),
  );
  let rows = 0;
  let rowsWithText = 0;
  for (const block of blocks) {
    for (const line of block.lines) {
      if (elementsWithText.has(line.elementId)) {
        rowsWithText = Math.max(rowsWithText, rows + line.row + 1);
      }
    }
    rows += block.rowCount;
  }
  return rowsWithText;
}
