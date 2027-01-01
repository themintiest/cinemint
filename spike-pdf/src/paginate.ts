import type { Block } from "./blocks.ts";
import type { ElementType } from "./screenplay.ts";
import type { Line, PlacedText } from "./wrap.ts";

export interface Page {
  /** Text, not the index of the page: a locked page can be "21A". */
  number: string;
  showNumber: boolean;
  /** The first line says where in the screenplay the page starts. */
  lines: Line[];
  /** Scene numbers, (MORE) and the repeated name. */
  marginTexts: PlacedText[];
}

export type PageNumbering = (
  index: number,
) => Pick<Page, "number" | "showNumber">;

export const countFromOne: PageNumbering = (index) => ({
  number: String(index + 1),
  showNumber: index > 0,
});

/** One row of a block. A row can hold lines from several columns. */
interface Row {
  block: Block;
  row: number;
}

/** The rows from `start` up to, but not including, `end`. */
export interface PageRange {
  start: number;
  end: number;
  /** No break kept every rule of spec 6.3, so the page was filled to the last row. */
  breaksRules: boolean;
  /** A manual page break cuts a speech on a full page, where (MORE) has no line. */
  withoutMore?: boolean;
}

const minimumLines = 2;

export function paginate(
  blocks: Block[],
  linesPerPage: number,
  numbering: PageNumbering = countFromOne,
): Page[] {
  return placePages(blocks, findPageRanges(blocks, linesPerPage), numbering);
}

export const toRows = (blocks: Block[]): Row[] =>
  blocks.flatMap((block) =>
    Array.from({ length: block.rowCount }, (_, row) => ({ block, row })),
  );

/** Ends each page at the last place that the page-break rules of spec 6.3 allow. */
export function findPageRanges(
  blocks: Block[],
  linesPerPage: number,
): PageRange[] {
  const rows = toRows(blocks);
  const contentEnd = rowsUntilLastText(blocks);
  const ranges: PageRange[] = [];
  let start = 0;
  while (start < contentEnd) {
    const range = nextPage(rows, start, contentEnd, linesPerPage);
    ranges.push(range);
    start = range.end;
  }
  if (rows.length === 0) return ranges;

  // Empty elements at the end fill the last page but never start another one, not even
  // with a manual page break.
  let last = ranges.at(-1);
  if (last === undefined) {
    last = { start: 0, end: 0, breaksRules: false };
    ranges.push(last);
  }
  while (
    last.end < rows.length &&
    (last.end === last.start || !startsPage(rows[last.end])) &&
    heightOf(rows, last.start, last.end + 1) <= linesPerPage
  ) {
    last.end += 1;
  }
  return ranges;
}

function nextPage(
  rows: Row[],
  start: number,
  contentEnd: number,
  linesPerPage: number,
): PageRange {
  let lastAllowed: number | undefined;
  let lastFitting: number | undefined;
  for (let end = start + 1; end <= contentEnd; end += 1) {
    const height = heightOf(rows, start, end);
    if (height > linesPerPage) break;
    if (end === contentEnd) return { start, end, breaksRules: false };
    const moreHeight = continuationAt(rows, end) ? 1 : 0;
    const hasRoom = height + moreHeight <= linesPerPage;
    if (startsPage(rows[end]))
      return { start, end, breaksRules: false, withoutMore: !hasRoom };
    if (!hasRoom) continue;
    lastFitting = end;
    if (mayBreakBefore(rows, start, end, contentEnd)) lastAllowed = end;
  }
  // No break keeps every rule, as in a Shot longer than a page: the page is filled.
  const end = lastAllowed ?? lastFitting;
  if (end === undefined) throw new Error("The page is too short for a line.");
  return { start, end, breaksRules: lastAllowed === undefined };
}

const startsPage = (row: Row | undefined): boolean =>
  row?.block.manualBreakRows?.includes(row.row) ?? false;

const nameRowCount = (block: Block): number =>
  block.rowTypes?.filter((type) => type === "character").length ?? 0;

/**
 * The texts to generate if a page ends right before this row. Right after the name,
 * where only a manual break can be, nothing has been said yet and nothing is generated.
 */
function continuationAt(rows: Row[], index: number): Block["continuation"] {
  const row = rows[index];
  return row !== undefined && row.row > nameRowCount(row.block)
    ? row.block.continuation
    : undefined;
}

const blankRowsBefore = (rows: Row[], start: number, index: number): number =>
  index > start && rows[index]?.row === 0
    ? (rows[index]?.block.blankRowsBefore ?? 0)
    : 0;

/** The rows a page uses, without a (MORE) at its end. */
function heightOf(rows: Row[], start: number, end: number): number {
  let height =
    end - start + (continuationAt(rows, start)?.repeatedName.length ?? 0);
  for (let index = start; index < end; index += 1)
    height += blankRowsBefore(rows, start, index);
  return height;
}

const shotLike = new Set<ElementType>(["subheader", "special", "shot"]);
const neverEndsPage = new Set<ElementType>([
  "sceneHeading",
  ...shotLike,
  "character",
  "parenthetical",
]);

function mayBreakBefore(
  rows: Row[],
  start: number,
  index: number,
  contentEnd: number,
): boolean {
  const above = rows[index - 1];
  const below = rows[index];
  if (above === undefined || below === undefined) return true;
  const typeAbove = above.block.rowTypes?.[above.row];
  const typeBelow = below.block.rowTypes?.[below.row];
  if (typeAbove === undefined || typeBelow === undefined) return true;

  // An empty element counts as something between a heading and the page end, and
  // between the top of a page and a Transition, although nobody can see it.
  if (above.block !== below.block) {
    const betweenHeadings =
      typeAbove === "sceneHeading" && typeBelow === "sceneHeading";
    const betweenShots = shotLike.has(typeAbove) && shotLike.has(typeBelow);
    return (
      betweenHeadings ||
      betweenShots ||
      (!neverEndsPage.has(typeAbove) && typeBelow !== "transition")
    );
  }

  // Inside a block, only Action and the Dialogue of a speech can be cut.
  if (typeAbove !== "action" && typeAbove !== "dialogue") return false;
  const blockStart = index - below.row;
  const firstTextRow = blockStart + nameRowCount(below.block);
  const nextManualBreak = below.block.manualBreakRows?.find(
    (row) => row > below.row,
  );
  const partEnd = Math.min(
    contentEnd,
    blockStart + (nextManualBreak ?? below.block.rowCount),
  );
  // Blank lines inside an element count as lines here.
  return (
    index - Math.max(start, firstTextRow) >= minimumLines &&
    partEnd - index >= minimumLines
  );
}

/**
 * Only `blankRowsBefore` is dropped at the top of a page. Blank lines inside an element
 * and empty elements stay.
 */
export function placePages(
  blocks: Block[],
  ranges: PageRange[],
  numbering: PageNumbering = countFromOne,
): Page[] {
  const rows = toRows(blocks);
  const contentEnd = rowsUntilLastText(blocks);
  return ranges.map(({ start, end, withoutMore }, index) => {
    const repeatedName = continuationAt(rows, start)?.repeatedName ?? [];
    const page: Page = {
      ...numbering(index),
      lines: [],
      marginTexts: [...repeatedName],
    };
    let pageRow = repeatedName.length;
    for (let current = start; current < end; current += 1) {
      const { block, row } = rows[current] as Row;
      pageRow += blankRowsBefore(rows, start, current);
      const onPage = <T extends PlacedText>(texts: T[]): T[] =>
        texts
          .filter((text) => text.row === row)
          .map((text) => ({ ...text, row: pageRow }));
      page.lines.push(...onPage(block.lines));
      page.marginTexts.push(...onPage(block.marginTexts));
      pageRow += 1;
    }
    const more =
      end < contentEnd && !withoutMore && continuationAt(rows, end)?.more;
    if (more) page.marginTexts.push({ ...more, row: pageRow });
    return page;
  });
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
