// Checks which fonts a finished PDF holds, and that every letter on its pages has the
// outline that the font file on this computer gives that letter.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import * as fontkit from "fontkit";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

interface PdfGlyph {
  unicode: string;
  fontChar: string;
}
interface PdfFont {
  name: string;
  data: Uint8Array;
}

/** The names in all font descriptors, also of fonts that no page uses. */
function embeddedFontNames(file: Buffer): string[] {
  const source = file.toString("latin1");
  const parts = [source];
  for (const { index, 0: start } of source.matchAll(/stream\r?\n/g)) {
    if (source.slice(index - 3, index) === "end") continue;
    try {
      parts.push(
        inflateSync(file.subarray(index + start.length)).toString("latin1"),
      );
    } catch {
      // Not compressed this way, so it is no list of objects.
    }
  }
  return parts.flatMap((part) =>
    Array.from(
      part.matchAll(/\/FontName\s*\/(?:[A-Z]{6}\+)?([\w-]+)/g),
      ([, name = ""]) => name,
    ),
  );
}

export interface FontReport {
  problems: string[];
  /** The fonts in the PDF, with the number of different letters checked in each. */
  letters: Map<string, number>;
}

export async function checkFonts(
  pdfPath: string,
  fontPaths: string[],
): Promise<FontReport> {
  const problems = new Set<string>();
  const sources = new Map(
    fontPaths.map((path) => {
      const font = fontkit.openSync(path) as fontkit.Font;
      return [font.postscriptName, font] as const;
    }),
  );
  const file = readFileSync(pdfPath);
  const inFile = embeddedFontNames(file);
  if (inFile.length === 0) problems.add("no font found in the file");
  for (const name of inFile)
    if (!sources.has(name)) problems.add(`the PDF holds the font ${name}`);

  const checked = new Map<string, Set<string>>();
  const task = getDocument({
    data: new Uint8Array(file),
    verbosity: 0,
    fontExtraProperties: true,
  });
  const pdf = await task.promise;
  interface OpenedFont {
    id: string;
    name: string;
    font: fontkit.Font;
  }
  const opened = new Map<string, OpenedFont>();
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const { fnArray, argsArray } = await page.getOperatorList();
    let current: OpenedFont | undefined;
    for (const [index, operator] of fnArray.entries()) {
      const args = argsArray[index] as unknown[];
      if (operator === OPS.setFont) {
        const id = args[0] as string;
        if (!opened.has(id)) {
          const { name, data } = page.commonObjs.get(id) as PdfFont;
          opened.set(id, {
            id,
            name: name.replace(/^[A-Z]{6}\+/, ""),
            font: fontkit.create(Buffer.from(data)) as fontkit.Font,
          });
        }
        current = opened.get(id);
      }
      if (operator !== OPS.showText || !current) continue;
      const { id, name, font } = current;
      const done = checked.get(name) ?? new Set();
      checked.set(name, done);
      const source = sources.get(name);
      if (!source) {
        problems.add(`page ${number} uses the font ${name}`);
        continue;
      }
      for (const glyph of args[0] as (PdfGlyph | number)[]) {
        if (typeof glyph === "number" || glyph.unicode === " ") continue;
        // By the glyph too: two different glyphs can claim to be the same letter.
        const key = `${id} ${glyph.fontChar} ${glyph.unicode}`;
        if (done.has(key)) continue;
        done.add(key);
        const outline = (from: fontkit.Font, character: string): string => {
          const codePoint = character.codePointAt(0) ?? 0;
          return from.hasGlyphForCodePoint(codePoint)
            ? from.glyphForCodePoint(codePoint).path.toSVG()
            : "";
        };
        const drawn = outline(font, glyph.fontChar);
        if (
          [...glyph.unicode].length !== 1 ||
          // Nothing may be drawn only where the font has a letter without an outline.
          !source.hasGlyphForCodePoint(glyph.unicode.codePointAt(0) ?? 0) ||
          drawn !== outline(source, glyph.unicode)
        )
          problems.add(
            `page ${number}: "${glyph.unicode}" is not drawn as in ${name}`,
          );
      }
    }
  }
  await task.destroy();
  return {
    problems: [...problems],
    letters: new Map(
      [...checked].map(([name, letters]) => [name, letters.size]),
    ),
  };
}
