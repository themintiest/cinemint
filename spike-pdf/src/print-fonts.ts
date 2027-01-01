import { existsSync } from "node:fs";
import { join } from "node:path";
import * as fontkit from "fontkit";
import { fontFolder } from "./font.ts";
import type { Mark } from "./screenplay.ts";

const downloaded = join(import.meta.dirname, "..", ".fonts");
const windowsFonts = join(process.env["SystemRoot"] ?? "C:\\Windows", "Fonts");

export const fontStyles: { name: string; marks: Mark[] }[] = [
  { name: "regular", marks: [] },
  { name: "bold", marks: ["bold"] },
  { name: "italic", marks: ["italic"] },
  { name: "bold italic", marks: ["bold", "italic"] },
];

export interface PrintFont {
  /** The name on the label, and the only family Typst may use for the page. */
  family: string;
  folder: string;
  /** In the order of `fontStyles`. */
  files: string[];
}

const courierNew: PrintFont = {
  family: "Courier New",
  folder: windowsFonts,
  files: ["cour.ttf", "courbd.ttf", "couri.ttf", "courbi.ttf"],
};

export const printFonts: PrintFont[] = [
  courierNew,
  {
    family: "Cinemint Mono",
    folder: fontFolder,
    files: ["Regular", "Bold", "Italic", "BoldItalic"].map(
      (style) => `CinemintMono-${style}.ttf`,
    ),
  },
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

// Permissions in the OS/2 table that forbid embedding the outlines, in full or in part.
const forbidsEmbedding = ["noEmbedding", "noSubsetting", "bitmapOnly"] as const;

/**
 * Stops instead of printing a page whose label is wrong: every style must be the named
 * family, allow embedding, draw every character, and be 0.600 em wide after rounding.
 */
export function checkPrintFont(printFont: PrintFont, text: string): void {
  for (const file of printFont.files) {
    const path = join(printFont.folder, file);
    if (!existsSync(path))
      throw new Error(`Missing ${path}. Run \`pnpm print-fonts\` first.`);
    const font = fontkit.openSync(path);
    if (font.type !== "TTF")
      throw new Error(`Not a single TrueType font: ${path}`);
    if (font.familyName !== printFont.family)
      throw new Error(`${path} is ${font.familyName}`);

    for (const permission of forbidsEmbedding) {
      if (font["OS/2"].fsType[permission])
        throw new Error(`${path} does not allow embedding: ${permission}`);
    }

    for (const character of new Set(text)) {
      const codePoint = character.codePointAt(0) ?? 0;
      if (!font.hasGlyphForCodePoint(codePoint))
        throw new Error(`${path} cannot draw ${character}`);
      const width =
        font.glyphForCodePoint(codePoint).advanceWidth / font.unitsPerEm;
      if (Math.round(width * 1000) !== 600)
        throw new Error(`${path}: ${character} is ${width} em wide`);
    }
  }
}
