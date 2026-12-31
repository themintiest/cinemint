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
 */
export function paginate(
  blocks: Block[],
  linesPerPage: number,
  numbering: PageNumbering = countFromOne,
): Page[] {
  const pages: Page[] = [];
  let nextRow = linesPerPage;

  for (const block of blocks) {
    const atTop = pages.length === 0 || nextRow >= linesPerPage;
    if (!atTop) nextRow += block.blankRowsBefore;

    let page = pages.at(-1);
    for (let row = 0; row < block.rowCount; row += 1) {
      if (page === undefined || nextRow >= linesPerPage) {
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
    }
  }
  return pages;
}
