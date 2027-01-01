// Compares the text that PDFium copies from a PDF with the screenplay, letter by letter.
// Nothing is normalized here: the PDF has to give back NFC by itself. Spec 6.4 lists the
// few things that PDFium may copy wrongly, if a second reader confirms the PDF.
import { readFileSync } from "node:fs";
import { PDFiumLibrary } from "@hyzyla/pdfium";
import * as mupdf from "mupdf";
import type { ShownRow } from "./check-pages.ts";

/** The copied text of each page, as Chrome and Edge would give it. */
export async function readWithPdfium(path: string): Promise<string[]> {
  const library = await PDFiumLibrary.init();
  const document = await library.loadDocument(readFileSync(path));
  const pages = [...document.pages()].map((page) => page.getText());
  document.destroy();
  library.destroy();
  return pages;
}

/** A page as MuPDF reads it. Unlike pdf.js, it returns each space as it is stored. */
export interface ExactPage {
  /** The text of each row. Row -1 is the page number. */
  rows: Map<number, string>;
  /** How much of the width from the first to the last letter has text above or below. */
  widthUsed: number;
}

interface MupdfLine {
  text: string;
  x: number;
  y: number;
  bbox: { x: number; w: number };
}

export function readWithMupdf(path: string, size: number): ExactPage[] {
  const document = mupdf.Document.openDocument(
    readFileSync(path),
    "application/pdf",
  );
  return Array.from({ length: document.countPages() }, (_, index) => {
    const { blocks } = JSON.parse(
      document
        .loadPage(index)
        .toStructuredText("preserve-whitespace")
        .asJSON(),
    ) as { blocks: { lines: MupdfLine[] }[] };
    const lines = blocks
      .flatMap((block) => block.lines)
      .sort((a, b) => a.x - b.x);
    const rows = new Map<number, string>();
    const columns = new Set<number>();
    for (const { text, y, bbox } of lines) {
      // Positions are cut to whole points here. Below 0 is only the page number.
      const row = Math.max(-1, Math.round((y + 0.5 - 72) / size - 0.8));
      const before = rows.get(row);
      rows.set(row, before === undefined ? text : `${before} ${text}`);
      for (let x = bbox.x; x < bbox.x + bbox.w; x += 1) columns.add(x);
    }
    const width = Math.max(...columns) - Math.min(...columns) + 1;
    return { rows, widthUsed: columns.size / width };
  });
}

export interface TextReport {
  problems: string[];
  /** Repeated lines that only PDFium leaves out. */
  leftOut: string[];
  /** The other accepted differences. */
  accepted: string[];
}

interface Accepted {
  what: string;
  /** How many expected rows and copied lines it explains. */
  rows: number;
  lines: number;
}

/**
 * The accepted differences that are not a missing line. Each must be exactly the one
 * described, and MuPDF must find the right text in the same row of the PDF.
 */
function findAccepted(
  rows: ShownRow[],
  index: number,
  copied: string[],
  page: ExactPage | undefined,
  family: string,
): Accepted | undefined {
  const isConfirmed = ({ row, text }: ShownRow): boolean =>
    page?.rows.get(row) === text;
  const current = rows[index];
  const line = copied[0];
  if (!current || line === undefined || !isConfirmed(current)) return undefined;
  const { text } = current;

  if (/ {2}/.test(text) && line === text.replace(/ {2,}/g, " "))
    return { what: "several spaces became one", rows: 1, lines: 1 };

  if (
    family === "Courier New" &&
    text.includes("\u00a0") &&
    line === text.replaceAll("\u00a0", " ")
  )
    return {
      what: "a non-breaking space became a normal one",
      rows: 1,
      lines: 1,
    };

  // PDFium guesses whether a page with little text in its width is written downwards.
  // Measured: the number moved up to 48% of the width, and never from 50%.
  const number = / (\d)$/.exec(text)?.[1];
  if (
    number !== undefined &&
    text.startsWith(`${number} `) &&
    page &&
    page.widthUsed < 0.5 &&
    line === text.slice(0, -2) &&
    copied[1] === number
  )
    return { what: "a scene number has its own line", rows: 1, lines: 2 };

  // Several lines in a row can end with a hyphen.
  let joined = text;
  for (let next = index + 1; next < rows.length; next += 1) {
    const below = rows[next] as ShownRow;
    if (
      !/\p{L}-$/u.test(joined) ||
      !/^[\p{L}\p{N}]/u.test(below.text) ||
      !isConfirmed(below)
    )
      return undefined;
    joined = `${joined.slice(0, -1)}\ufffe${below.text}`;
    if (line === joined)
      return {
        what: "a hyphen and its line break were lost",
        rows: next - index + 1,
        lines: 1,
      };
  }
  return undefined;
}

/**
 * A line may be missing if it is identical to the line directly above it, and the second
 * reader finds it in its place. `findAccepted` has the other accepted differences.
 */
export function compareText(
  expected: ShownRow[][],
  pdfium: string[],
  secondReader: ShownRow[][],
  exactPages: ExactPage[],
  family: string,
): TextReport {
  const report: TextReport = { problems: [], leftOut: [], accepted: [] };
  if (pdfium.length !== expected.length)
    report.problems.push(
      `PDFium reads ${pdfium.length} pages instead of ${expected.length}`,
    );
  expected.forEach((rows, page) => {
    const pageText = pdfium[page] ?? "";
    const copied = pageText === "" ? [] : pageText.split("\r\n");
    let next = 0;
    for (let index = 0; index < rows.length; index += 1) {
      const { row, x, text } = rows[index] as ShownRow;
      if (copied[next] === text) {
        next += 1;
        continue;
      }
      const place = `page ${page + 1}, line ${row + 1}`;
      const above = rows[index - 1];
      const isRepeated =
        above?.row === row - 1 && above.x === x && above.text === text;
      const isInPdf = secondReader[page]?.some(
        (found) =>
          found.row === row &&
          Math.abs(found.x - x) < 0.05 &&
          found.text === text,
      );
      if (isRepeated && isInPdf) {
        report.leftOut.push(`${place}: "${text}"`);
        continue;
      }
      const accepted = findAccepted(
        rows,
        index,
        copied.slice(next),
        exactPages[page],
        family,
      );
      if (accepted) {
        report.accepted.push(`${place}: ${accepted.what}`);
        index += accepted.rows - 1;
        next += accepted.lines;
        continue;
      }
      report.problems.push(
        `${place}: "${copied[next] ?? "nothing"}" instead of "${text}"`,
      );
      return;
    }
    if (next < copied.length)
      report.problems.push(`page ${page + 1}: "${copied[next]}" is too much`);
  });
  return report;
}
