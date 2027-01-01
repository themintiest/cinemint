import { join } from "node:path";
import {
  cinemintMono,
  courierNew,
  openFont,
  type FontFiles,
} from "./font.ts";
import type { Mark } from "./screenplay.ts";

const downloaded = join(import.meta.dirname, "..", ".fonts");

export const fontStyles: { name: string; marks: Mark[] }[] = [
  { name: "regular", marks: [] },
  { name: "bold", marks: ["bold"] },
  { name: "italic", marks: ["italic"] },
  { name: "bold italic", marks: ["bold", "italic"] },
];

export const printFonts: FontFiles[] = [
  courierNew,
  cinemintMono,
  {
    family: "FreeMono",
    folder: join(downloaded, "freemono"),
    files: ["", "Bold", "Oblique", "BoldOblique"].map(
      (style) => `FreeMono${style}.ttf`,
    ),
  },
  {
    family: "Cousine",
    folder: join(downloaded, "cousine"),
    files: ["Regular", "Bold", "Italic", "BoldItalic"].map(
      (style) => `Cousine-${style}.ttf`,
    ),
  },
];

/**
 * Stops instead of printing a page whose label is wrong: every style must be the named
 * family, allow embedding, draw every character, and be 0.600 em wide after rounding.
 */
export function checkPrintFont(printFont: FontFiles, text: string): void {
  for (const file of printFont.files) {
    const font = openFont(printFont, file);
    for (const character of new Set(text)) {
      const codePoint = character.codePointAt(0) ?? 0;
      if (!font.hasGlyphForCodePoint(codePoint))
        throw new Error(`${file} cannot draw ${character}`);
      const width =
        font.glyphForCodePoint(codePoint).advanceWidth / font.unitsPerEm;
      if (Math.round(width * 1000) !== 600)
        throw new Error(`${file}: ${character} is ${width} em wide`);
    }
  }
}
