import { elementCells, type Cell } from "./cells.ts";
import {
  elementColumn,
  leftSceneNumberUnits,
  rightSceneNumberInsetUnits,
  type PageGeometry,
} from "./page-geometry.ts";
import type { ElementType, ScreenplayElement } from "./screenplay.ts";
import { placeText, wrapElement, type Line, type PlacedText } from "./wrap.ts";

/**
 * Text that page breaking handles as one piece with a height, such as a whole speech.
 * Several lines may share a row, so a block can have more than one column.
 */
export interface Block {
  blankRowsBefore: number;
  rowCount: number;
  lines: Line[];
  /** Generated text beside the lines, such as scene numbers. */
  marginTexts: PlacedText[];
  /**
   * What each row holds. The page-break rules depend on it: a block made by hand
   * without it may be cut anywhere.
   */
  rowTypes?: ElementType[];
  /** Rows that start a page because the writer asked for it. */
  manualBreakRows?: number[];
  /** Generated where a page break cuts a speech. Missing if the speech has no name. */
  continuation?: { more: PlacedText; repeatedName: PlacedText[] };
}

type ElementBlock = Block &
  Required<Pick<Block, "rowTypes" | "manualBreakRows">>;

const belongsToSpeech = (type: ElementType): boolean =>
  type === "dialogue" || type === "parenthetical";

export function toBlocks(
  elements: ScreenplayElement[],
  page: PageGeometry,
): Block[] {
  const blocks: Block[] = [];
  let sceneNumber = 0;
  let speech: ElementBlock | undefined;

  for (const element of elements) {
    const continuesSpeech =
      speech !== undefined && belongsToSpeech(element.type);
    const block: ElementBlock =
      continuesSpeech && speech
        ? speech
        : {
            blankRowsBefore: belongsToSpeech(element.type) ? 0 : 1,
            rowCount: 0,
            lines: [],
            marginTexts: [],
            rowTypes: [],
            manualBreakRows: [],
          };
    if (!continuesSpeech) blocks.push(block);

    const column = elementColumn(element.type, page);
    const lines = wrapElement(
      element.id,
      elementCells(element),
      block.rowCount,
      column,
      page,
    );
    if (element.type === "sceneHeading") {
      sceneNumber += 1;
      block.marginTexts.push(
        ...sceneNumbers(sceneNumber, block.rowCount, page),
      );
    }
    if (element.pageBreakBefore) block.manualBreakRows.push(block.rowCount);
    if (element.type === "character") {
      const continuation = speechContinuation(element, page);
      if (continuation) block.continuation = continuation;
    }
    block.lines.push(...lines);
    block.rowTypes.push(...lines.map(() => element.type));
    block.rowCount += lines.length;
    speech =
      element.type === "character" || belongsToSpeech(element.type)
        ? block
        : undefined;
  }
  return blocks;
}

function speechContinuation(
  character: ScreenplayElement,
  page: PageGeometry,
): Block["continuation"] {
  const name = character.content
    .map((run) => run.text)
    .join("")
    .normalize("NFC")
    .trim();
  // OPEN: what to repeat when there is no name. For now, nothing is generated.
  if (name === "") return undefined;
  const column = elementColumn("character", page);
  const place = (text: string): PlacedText[] =>
    wrapElement(
      character.id,
      elementCells({ ...character, content: [{ text }] }),
      0,
      column,
      page,
    );
  const [more] = place("(MORE)");
  if (more === undefined) throw new Error("(MORE) has no line.");
  // OPEN: which spellings count as (CONT'D). For now, any case and both apostrophes.
  const isContinued = /\(cont['\u2019]d\)$/i.test(name);
  const repeatedName = place(isContinued ? name : `${name} (CONT'D)`);
  // OPEN: a name so long that two lines and (MORE) do not fit under it. For now,
  // nothing is generated.
  if (repeatedName.length + 3 > page.linesPerPage) return undefined;
  return { more, repeatedName };
}

function sceneNumbers(
  sceneNumber: number,
  row: number,
  page: PageGeometry,
): PlacedText[] {
  const cells: Cell[] = [...String(sceneNumber)].map((text) => ({
    text,
    marks: ["bold"],
    sourceStart: 0,
  }));
  const widthUnits = cells.length * page.characterWidthUnits;
  const rightNumberEnd = page.widthUnits - rightSceneNumberInsetUnits;
  return [leftSceneNumberUnits, rightNumberEnd - widthUnits].map((xUnits) =>
    placeText(cells, row, { xUnits, widthUnits, align: "left" }, page),
  );
}
