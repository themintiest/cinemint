import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import * as fontkit from "fontkit";
import type { Page } from "./paginate.ts";

export const typst = join(import.meta.dirname, "..", ".typst", "typst.exe");

/** Four files of one family, on this computer. */
export interface FontFiles {
  /** The only family that Typst may use. */
  family: string;
  folder: string;
  /** In the order regular, bold, italic, bold italic. */
  files: string[];
}

// Read where Windows keeps it, and never copied.
export const courierNew: FontFiles = {
  family: "Courier New",
  folder: join(process.env["SystemRoot"] ?? "C:\\Windows", "Fonts"),
  files: ["cour.ttf", "courbd.ttf", "couri.ttf", "courbi.ttf"],
};
export const cinemintMono: FontFiles = {
  family: "Cinemint Mono",
  folder: join(import.meta.dirname, "../../assets/fonts/cinemint-mono"),
  files: ["Regular", "Bold", "Italic", "BoldItalic"].map(
    (style) => `CinemintMono-${style}.ttf`,
  ),
};

// Permissions in the OS/2 table that forbid embedding the outlines, in full or in part.
const forbidsEmbedding = ["noEmbedding", "noSubsetting", "bitmapOnly"] as const;

/** Stops unless the file is a TrueType font of the family that allows embedding. */
export function openFont(
  { family, folder }: FontFiles,
  file: string,
): fontkit.Font {
  const path = join(folder, file);
  if (!existsSync(path)) throw new Error(`Missing ${path}`);
  const font = fontkit.openSync(path);
  if (font.type !== "TTF")
    throw new Error(`Not a single TrueType font: ${path}`);
  if (font.familyName !== family)
    throw new Error(`${path} is ${font.familyName}`);
  for (const permission of forbidsEmbedding)
    if (font["OS/2"].fsType[permission])
      throw new Error(`${path} does not allow embedding: ${permission}`);
  return font;
}

/**
 * Typst searches the whole folder by family name. A second file of the same family could
 * be embedded without a check, so the files it finds must be the checked ones.
 */
function checkFilesForTypst({ family, folder, files }: FontFiles): void {
  if (!existsSync(typst))
    throw new Error("Typst is missing. Run `pnpm typst` first.");
  const { stdout } = spawnSync(
    typst,
    [
      ...["fonts", "--variants", "--ignore-system-fonts"],
      ...["--ignore-embedded-fonts", "--font-path", folder],
    ],
    { encoding: "utf8" },
  );
  // The family is on a line of its own, its files follow, and a blank line ends it.
  const part = `\n${stdout.replaceAll("\r", "")}`
    .split(`\n${family}\n`)[1]
    ?.split("\n\n")[0];
  const found = Array.from(
    (part ?? "").matchAll(/^ *[├└] (.+)$/gm),
    ([, path = ""]) => basename(path).toLowerCase(),
  );
  const checked = files.map((file) => file.toLowerCase());
  if (found.sort().join() !== checked.sort().join())
    throw new Error(
      `Typst finds other files of ${family} than the checked ones: ${found.join(", ")}`,
    );
}

/** A font that may be embedded. Only `readFont` makes one, so drawing needs the check. */
export interface MonospaceFont {
  family: string;
  folder: string;
  characterWidthEm: number;
  /** Characters that at least one of the four styles cannot draw. */
  missingFrom: (pages: Page[]) => string[];
}

export function readFont(fontFiles: FontFiles): MonospaceFont {
  const styles = fontFiles.files.map((file) => openFont(fontFiles, file));
  checkFilesForTypst(fontFiles);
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
    family: fontFiles.family,
    folder: fontFiles.folder,
    characterWidthEm,
    missingFrom: (pages) => {
      const texts = pages
        .flatMap((page) => [...page.lines, ...page.marginTexts])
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
