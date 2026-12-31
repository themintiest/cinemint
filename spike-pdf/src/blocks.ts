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
}

const belongsToSpeech = (type: ElementType): boolean =>
  type === "dialogue" || type === "parenthetical";

export function toBlocks(
  elements: ScreenplayElement[],
  page: PageGeometry,
): Block[] {
  const blocks: Block[] = [];
  let sceneNumber = 0;
  let speech: Block | undefined;

  for (const element of elements) {
    const continuesSpeech =
      speech !== undefined && belongsToSpeech(element.type);
    const block: Block =
      continuesSpeech && speech
        ? speech
        : {
            blankRowsBefore: belongsToSpeech(element.type) ? 0 : 1,
            rowCount: 0,
            lines: [],
            marginTexts: [],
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
    block.lines.push(...lines);
    block.rowCount += lines.length;
    speech =
      element.type === "character" || belongsToSpeech(element.type)
        ? block
        : undefined;
  }
  return blocks;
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
