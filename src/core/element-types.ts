export type ElementType =
  | "sceneHeading"
  | "action"
  | "character"
  | "parenthetical"
  | "dialogue"
  | "transition"
  | "subheader"
  | "special"
  | "shot";

export interface ElementStyle {
  capitals: boolean;
  bold: boolean;
  /** Shown and exported around the text, never stored. */
  parentheses: boolean;
  /** Whether bold, italic, underline and strikethrough are shown. */
  showsFormatting: boolean;
  canBeCentered: boolean;
  align: "left" | "right";
  /** Measured from the left edge of the page, the same on every paper size. */
  startInches: number;
  widthInches: number | "toRightMargin";
  blankLinesBefore: 0 | 1;
}

const FULL_WIDTH = {
  parentheses: false,
  canBeCentered: false,
  align: "left",
  startInches: 1.5,
  widthInches: "toRightMargin",
  blankLinesBefore: 1,
} as const;

/** The one place that says how each element looks, on screen and on paper. */
export const ELEMENT_STYLES: Readonly<
  Record<ElementType, Readonly<ElementStyle>>
> = {
  sceneHeading: {
    ...FULL_WIDTH,
    capitals: true,
    bold: true,
    showsFormatting: false,
  },
  action: {
    ...FULL_WIDTH,
    capitals: false,
    bold: false,
    showsFormatting: true,
    canBeCentered: true,
  },
  character: {
    ...FULL_WIDTH,
    capitals: true,
    bold: false,
    showsFormatting: false,
    startInches: 3.7,
  },
  parenthetical: {
    ...FULL_WIDTH,
    capitals: false,
    bold: false,
    parentheses: true,
    showsFormatting: true,
    startInches: 3.1,
    widthInches: 2.5,
    blankLinesBefore: 0,
  },
  dialogue: {
    ...FULL_WIDTH,
    capitals: false,
    bold: false,
    showsFormatting: true,
    startInches: 2.5,
    widthInches: 3.5,
    blankLinesBefore: 0,
  },
  transition: {
    ...FULL_WIDTH,
    capitals: true,
    bold: false,
    showsFormatting: false,
    align: "right",
  },
  subheader: {
    ...FULL_WIDTH,
    capitals: true,
    bold: true,
    showsFormatting: false,
  },
  special: {
    ...FULL_WIDTH,
    capitals: true,
    bold: false,
    showsFormatting: true,
  },
  shot: {
    ...FULL_WIDTH,
    capitals: true,
    bold: false,
    showsFormatting: true,
  },
};

/** Every type, in the order in which the interface lists them. */
export const ELEMENT_TYPES = Object.keys(
  ELEMENT_STYLES,
) as readonly ElementType[];

export function isElementType(value: unknown): value is ElementType {
  return typeof value === "string" && Object.hasOwn(ELEMENT_STYLES, value);
}

export const PAGE_MARGIN_INCHES = { top: 1, right: 1, bottom: 1 } as const;
