// Reads positions, text and font style back from a finished PDF.
import { readFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface PdfText {
  /** Points from the left edge of the page. */
  x: number;
  /** Points from the top edge of the page to the baseline. */
  baseline: number;
  text: string;
  fontName: string;
  fontSize: number;
}

export interface PdfPage {
  width: number;
  height: number;
  texts: PdfText[];
}

export async function readPdf(path: string): Promise<PdfPage[]> {
  const task = getDocument({
    data: new Uint8Array(readFileSync(path)),
    verbosity: 0,
    // Without this, the names of the fonts are missing.
    fontExtraProperties: true,
  });
  const pdf = await task.promise;
  const pages: PdfPage[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    // Font names are only known after the drawing commands have been read.
    await page.getOperatorList();
    const [, , width = 0, height = 0] = page.view;
    const { items } = await page.getTextContent({
      // Otherwise "ﬁ" comes back as two letters.
      disableNormalization: true,
    });
    const texts: PdfText[] = [];
    for (const item of items) {
      if (!("str" in item) || item.str.trim() === "") continue;
      const [, , , fontSize, x, y] = item.transform as number[];
      const font = page.commonObjs.get(item.fontName) as { name: string };
      texts.push({
        x: x ?? NaN,
        baseline: height - (y ?? NaN),
        text: item.str,
        fontName: font.name,
        fontSize: fontSize ?? NaN,
      });
    }
    pages.push({ width, height, texts });
  }
  await task.destroy();
  return pages;
}
