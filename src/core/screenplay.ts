import type { ElementType } from "./element-types";
import { newId } from "./new-id";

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

/** The elements of a new screenplay: one empty Scene Heading. */
export function blankElements(): ScreenplayElement[] {
  return [{ id: newId(), type: "sceneHeading", content: [] }];
}
