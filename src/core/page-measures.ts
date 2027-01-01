import {
  ELEMENT_STYLES,
  type ElementType,
  PAGE_MARGIN_INCHES,
} from "./element-types";
import { characterWidthEm, type PageSize, type PageStyle } from "./page-style";

// Lengths are whole numbers of a unit that divides inches, millimeters and
// points evenly. With fractions, 35 characters could become 34.999.
const UNITS_PER_INCH = 9_144_000;
const UNITS_PER_MM = UNITS_PER_INCH / 25.4;
const UNITS_PER_POINT = UNITS_PER_INCH / 72;

const inches = (length: number) => Math.round(length * UNITS_PER_INCH);
const millimeters = (length: number) => Math.round(length * UNITS_PER_MM);
const points = (length: number) => Math.round(length * UNITS_PER_POINT);

const PAPER: Readonly<Record<PageSize, { width: number; height: number }>> = {
  A4: { width: millimeters(210), height: millimeters(297) },
  Letter: { width: inches(8.5), height: inches(11) },
};

export function paperSizeInches(pageSize: PageSize) {
  const { width, height } = PAPER[pageSize];
  return { width: width / UNITS_PER_INCH, height: height / UNITS_PER_INCH };
}

/**
 * How many characters fit in a column. The fonts differ by less than 0.001 em,
 * so the rounded width gives the same lines in all of them.
 */
function charactersIn(
  column: number,
  fontSizePt: number,
  widthEm: number,
): number {
  const thousandthsOfEm = Math.round(widthEm * 1000);
  return Math.floor((column * 1000) / (points(fontSizePt) * thousandthsOfEm));
}

/**
 * The characters in a full line of an element. For a Parenthetical this is the
 * first line, with its "(".
 */
export function charactersPerLine(type: ElementType, style: PageStyle): number {
  const { startInches, widthInches } = ELEMENT_STYLES[type];
  const column =
    widthInches === "toRightMargin"
      ? PAPER[style.pageSize].width -
        inches(startInches) -
        inches(PAGE_MARGIN_INCHES.right)
      : inches(widthInches);
  return charactersIn(
    column,
    style.fontSizePt,
    characterWidthEm(style.fontFamily),
  );
}

export function linesPerPage({ pageSize, fontSizePt }: PageStyle): number {
  const { top, bottom } = PAGE_MARGIN_INCHES;
  const height = PAPER[pageSize].height - inches(top) - inches(bottom);
  return Math.floor(height / points(fontSizePt));
}
