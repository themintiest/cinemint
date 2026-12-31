import { join } from "node:path";
import * as fontkit from "fontkit";
import type { Page } from "./paginate.ts";

export const fontFolder = join(
  import.meta.dirname,
  "../../assets/fonts/cinemint-mono",
);
export const fontFamily = "Cinemint Mono";

const files = ["Regular", "Bold", "Italic", "BoldItalic"].map((style) =>
  join(fontFolder, `CinemintMono-${style}.ttf`),
);

export interface MonospaceFont {
  characterWidthEm: number;
  /** Characters that at least one of the four styles cannot draw. */
  missingFrom: (pages: Page[]) => string[];
}

export function readFont(): MonospaceFont {
  const styles = files.map((file) => {
    const font = fontkit.openSync(file);
    if (font.type !== "TTF")
      throw new Error(`Not a single TrueType font: ${file}`);
    return font;
  });
  const widths = new Set(
    styles.map(
      (font) => font.glyphForCodePoint(0x6e).advanceWidth / font.unitsPerEm,
    ),
  );
  const [characterWidthEm] = widths;
  if (characterWidthEm === undefined || widths.size !== 1) {
    throw new Error(
      `The styles have different character widths: ${[...widths].join(", ")}`,
    );
  }
  return {
    characterWidthEm,
    missingFrom: (pages) => {
      const texts = pages
        .flatMap((page) => page.lines)
        .flatMap((line) => line.spans);
      const characters = new Set(texts.flatMap((span) => [...span.text]));
      return [...characters].filter((character) =>
        styles.some(
          (font) => !font.hasGlyphForCodePoint(character.codePointAt(0) ?? 0),
        ),
      );
    },
  };
}
