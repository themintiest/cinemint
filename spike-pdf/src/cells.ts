import type { ElementType, Mark, ScreenplayElement } from "./screenplay.ts";

/** One character position on a line. */
export interface Cell {
  text: string;
  marks: Mark[];
  /** Where the character starts in the element's stored text, in NFC. */
  sourceStart: number;
}

interface ElementStyle {
  capitals: boolean;
  bold: boolean;
  formattable: boolean;
}

// The table in spec 4.5.
const elementStyles: Record<ElementType, ElementStyle> = {
  sceneHeading: { capitals: true, bold: true, formattable: false },
  subheader: { capitals: true, bold: true, formattable: false },
  character: { capitals: true, bold: false, formattable: false },
  transition: { capitals: true, bold: false, formattable: false },
  special: { capitals: true, bold: false, formattable: true },
  shot: { capitals: true, bold: false, formattable: true },
  action: { capitals: false, bold: false, formattable: true },
  parenthetical: { capitals: false, bold: false, formattable: true },
  dialogue: { capitals: false, bold: false, formattable: true },
};

const segmenter = new Intl.Segmenter("vi", { granularity: "grapheme" });
const graphemes = (text: string): string[] =>
  [...segmenter.segment(text)].map((s) => s.segment);

export interface ElementCells {
  cells: Cell[];
  textLength: number;
}

export function elementCells(element: ScreenplayElement): ElementCells {
  const style = elementStyles[element.type];
  const cells: Cell[] = [];
  let position = 0;
  for (const run of element.content) {
    const marks = style.bold
      ? (["bold"] as Mark[])
      : style.formattable
        ? (run.marks ?? [])
        : [];
    for (const typed of graphemes(run.text.normalize("NFC"))) {
      // Capitals can be longer than what was typed: ß becomes SS.
      for (const text of style.capitals
        ? graphemes(typed.toUpperCase())
        : [typed]) {
        cells.push({ text, marks, sourceStart: position });
      }
      position += typed.length;
    }
  }
  if (element.type === "parenthetical") {
    // Without visible text it prints one blank line, not "()". The line still
    // covers the whole stored text.
    const isBlank = cells.every(({ text }) => text === " " || text === "\n");
    if (isBlank) return { cells: [], textLength: position };
    cells.unshift({ text: "(", marks: [], sourceStart: 0 });
    cells.push({ text: ")", marks: [], sourceStart: position });
  }
  return { cells, textLength: position };
}
