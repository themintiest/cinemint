import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { MonospaceFont } from "./font.ts";
import { pageNumberTopUnits, type PageGeometry } from "./page-geometry.ts";
import type { Page } from "./paginate.ts";
import { toPoints } from "./units.ts";
import type { PlacedText, Span } from "./wrap.ts";

const root = join(import.meta.dirname, "..");
const typst = join(root, ".typst", "typst.exe");

/** Everything `page.typ` needs. Typst only draws it; lengths are in points. */
interface Drawing {
  fontFamily: string;
  fontSizePt: number;
  widthPt: number;
  heightPt: number;
  pages: {
    xPt: number;
    baselinePt: number;
    widthPt: number;
    spans: Span[];
  }[][];
}

export function toDrawing(
  pages: Page[],
  page: PageGeometry,
  fontFamily: string,
): Drawing {
  const draw = (
    text: PlacedText,
    topUnits: number,
  ): Drawing["pages"][number][number] => ({
    xPt: toPoints(text.xUnits),
    baselinePt: toPoints(
      topUnits + text.row * page.lineHeightUnits + page.baselineInLineUnits,
    ),
    // A third of a character more than the count, so Typst never wraps by itself.
    widthPt: toPoints((text.characterCount + 1 / 3) * page.characterWidthUnits),
    spans: text.spans,
  });
  return {
    fontFamily,
    fontSizePt: toPoints(page.lineHeightUnits),
    widthPt: toPoints(page.widthUnits),
    heightPt: toPoints(page.heightUnits),
    pages: pages.map(({ number, showNumber, lines, marginTexts }) => {
      // In reading order, because copied text keeps the order of drawing.
      const texts = [...lines, ...marginTexts]
        .sort((a, b) => a.row - b.row || a.xUnits - b.xUnits)
        .map((text) => draw(text, page.topMarginUnits));
      if (!showNumber) return texts;
      const label = `${number}.`;
      const pageNumber: PlacedText = {
        row: 0,
        xUnits: page.rightEdgeUnits - label.length * page.characterWidthUnits,
        characterCount: label.length,
        spans: [{ text: label, marks: [] }],
      };
      return [draw(pageNumber, pageNumberTopUnits), ...texts];
    }),
  };
}

/** Where each line went. The checking script needs it for lines that show nothing. */
export const toLayout = (pages: Page[]) =>
  pages.map(({ lines }) =>
    lines.map(({ elementId, start, end, row }) => ({
      elementId,
      start,
      end,
      row,
    })),
  );

export function renderPdf(
  pages: Page[],
  page: PageGeometry,
  font: MonospaceFont,
  name: string,
): string {
  if (!existsSync(typst))
    throw new Error("Typst is missing. Run `pnpm typst` first.");
  mkdirSync(join(root, "out"), { recursive: true });
  writeFileSync(
    join(root, "out", `${name}.json`),
    JSON.stringify(toDrawing(pages, page, font.family)),
  );
  writeFileSync(
    join(root, "out", `${name}.layout.json`),
    JSON.stringify(toLayout(pages)),
  );
  const pdf = join(root, "out", `${name}.pdf`);
  rmSync(pdf, { force: true });
  const { status, stderr, error } = spawnSync(
    typst,
    [
      ...["compile", "--root", root, "--ignore-system-fonts"],
      ...["--font-path", font.folder],
      ...["--input", `drawing=/out/${name}.json`],
      ...[join(root, "src", "page.typ"), pdf],
    ],
    { encoding: "utf8" },
  );
  // Typst only warns when it does not find the font, and then draws with another one.
  if (error || status !== 0 || stderr !== "") {
    rmSync(pdf, { force: true });
    throw error ?? new Error(`Typst: ${stderr}`);
  }
  return pdf;
}
