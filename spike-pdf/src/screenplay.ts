// The parts of the model in spec 4.2 that this ticket needs.
export type ElementType =
  | "sceneHeading"
  | "action"
  | "character"
  | "dialogue"
  | "parenthetical"
  | "transition"
  | "subheader"
  | "special"
  | "shot";

export type Mark = "bold" | "italic" | "underline" | "strikethrough";

export interface TextRun {
  text: string;
  marks?: Mark[];
}

export interface ScreenplayElement {
  id: string;
  type: ElementType;
  content: TextRun[];
  pageBreakBefore?: boolean;
}
