import type { ElementType } from "./screenplay.ts";
import {
  inches,
  unitsPerMillimeter,
  unitsPerPoint,
  wholeUnits,
} from "./units.ts";

export type PageSize = "A4" | "Letter";

/** All sizes are in whole units and measured from the top left corner of the page. */
export interface PageGeometry {
  widthUnits: number;
  heightUnits: number;
  topMarginUnits: number;
  rightEdgeUnits: number;
  characterWidthUnits: number;
  lineHeightUnits: number;
  baselineInLineUnits: number;
  linesPerPage: number;
}

/** A place to put text. Half a page is a column too. */
export interface Column {
  xUnits: number;
  widthUnits: number;
  align: "left" | "right";
  /** How far the second and later lines of an element start inside the column. */
  laterLinesIndentUnits?: number;
}

const paperUnits: Record<PageSize, { width: number; height: number }> = {
  A4: { width: 210 * unitsPerMillimeter, height: 297 * unitsPerMillimeter },
  Letter: { width: inches(8.5), height: inches(11) },
};

const margin = {
  left: inches(1.5),
  top: inches(1),
  right: inches(1),
  bottom: inches(1),
};

export const pageNumberTopUnits = inches(0.5);
export const leftSceneNumberUnits = inches(0.75);
export const rightSceneNumberInsetUnits = inches(0.5);

export function pageGeometry(
  pageSize: PageSize,
  fontSizePt: number,
  characterWidthEm: number,
): PageGeometry {
  const { width, height } = paperUnits[pageSize];
  const thousandthsOfEm = Math.round(characterWidthEm * 1000);
  const lineHeightUnits = wholeUnits(fontSizePt * unitsPerPoint);
  return {
    widthUnits: width,
    heightUnits: height,
    topMarginUnits: margin.top,
    rightEdgeUnits: width - margin.right,
    characterWidthUnits: wholeUnits((thousandthsOfEm * lineHeightUnits) / 1000),
    lineHeightUnits,
    // Cinemint Mono keeps its accents within 0.80 em above the baseline.
    baselineInLineUnits: wholeUnits(lineHeightUnits * 0.8),
    linesPerPage: Math.floor(
      (height - margin.top - margin.bottom) / lineHeightUnits,
    ),
  };
}

export function elementColumn(type: ElementType, page: PageGeometry): Column {
  const toRightMargin = (xUnits: number): Column => ({
    xUnits,
    widthUnits: page.rightEdgeUnits - xUnits,
    align: "left",
  });
  switch (type) {
    case "character":
      return toRightMargin(inches(3.7));
    case "parenthetical":
      return {
        xUnits: inches(3.1),
        widthUnits: inches(2.5),
        align: "left",
        // Later lines start under the text, not under the opening parenthesis.
        laterLinesIndentUnits: page.characterWidthUnits,
      };
    case "dialogue":
      return { xUnits: inches(2.5), widthUnits: inches(3.5), align: "left" };
    case "transition":
      return { ...toRightMargin(margin.left), align: "right" };
    case "sceneHeading":
    case "action":
    case "subheader":
    case "special":
    case "shot":
      return toRightMargin(margin.left);
  }
}

/** The part of the column that one line of an element may use. */
export function lineColumn(column: Column, lineIndex: number): Column {
  const indent = lineIndex > 0 ? (column.laterLinesIndentUnits ?? 0) : 0;
  return {
    xUnits: column.xUnits + indent,
    widthUnits: column.widthUnits - indent,
    align: column.align,
  };
}

/** The one place that decides how many characters fit in a line. */
export function charactersPerLine(column: Column, page: PageGeometry): number {
  return Math.floor(column.widthUnits / page.characterWidthUnits);
}
