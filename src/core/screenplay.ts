import type { ElementType } from "./element-types";
import { newId } from "./new-id";
import type { PageStyle } from "./page-style";

export type Mark = "bold" | "italic" | "underline" | "strikethrough";

export interface TextRun {
  /** As typed. May contain line breaks as "\n". */
  text: string;
  marks?: Mark[];
}

export interface ScreenplayElement {
  id: string;
  type: ElementType;
  content: TextRun[];
  /** Only an Action can be centered. */
  centered?: boolean;
  pageBreakBefore?: boolean;
}

/** An element without its text. */
export type ElementValues = Omit<ScreenplayElement, "content">;

export interface TitlePage {
  title: string;
  author: string;
  credit?: string;
  contact?: string;
  draftDate?: string;
  titleFontSizePt: number;
}

export const BLANK_TITLE_PAGE: Readonly<TitlePage> = {
  title: "",
  author: "",
  titleFontSizePt: 12,
};

/** Goes up with every change to the structure of the file. */
export const SCHEMA_VERSION = 1;

/** One complete screenplay. */
export interface ScreenplayDocument {
  id: string;
  schemaVersion: number;
  titlePage: TitlePage;
  pageStyle: PageStyle;
  elements: readonly ScreenplayElement[];
}

/** The elements of a new screenplay: one empty Scene Heading. */
export function blankElements(): ScreenplayElement[] {
  return [{ id: newId(), type: "sceneHeading", content: [] }];
}
