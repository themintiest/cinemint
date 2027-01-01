// Compares the text that PDFium copies from a PDF with the screenplay, letter by letter.
// Nothing is normalized here: the PDF has to give back NFC by itself.
import { readFileSync } from "node:fs";
import { PDFiumLibrary } from "@hyzyla/pdfium";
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

export interface TextReport {
  problems: string[];
  /** Lines that only PDFium leaves out, which spec 6.4 accepts. */
  leftOut: string[];
}

/**
 * The only accepted difference: a line may be missing if it is identical to the line
 * directly above it, and the second reader finds it in its place.
 */
export function compareText(
  expected: ShownRow[][],
  pdfium: string[],
  secondReader: ShownRow[][],
): TextReport {
  const report: TextReport = { problems: [], leftOut: [] };
  if (pdfium.length !== expected.length)
    report.problems.push(
      `PDFium reads ${pdfium.length} pages instead of ${expected.length}`,
    );
  expected.forEach((rows, page) => {
    const text = pdfium[page] ?? "";
    const copied = text === "" ? [] : text.split("\r\n");
    let next = 0;
    for (const [index, { row, x, text }] of rows.entries()) {
      if (copied[next] === text) {
        next += 1;
        continue;
      }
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
        report.leftOut.push(`page ${page + 1}, line ${row + 1}: "${text}"`);
        continue;
      }
      report.problems.push(
        `page ${page + 1}, line ${row + 1}: "${copied[next] ?? "nothing"}" instead of "${text}"`,
      );
      return;
    }
    if (next < copied.length)
      report.problems.push(`page ${page + 1}: "${copied[next]}" is too much`);
  });
  return report;
}
