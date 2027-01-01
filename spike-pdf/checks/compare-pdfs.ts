// Compares two finished PDFs of the same screenplay in two fonts, without using the
// layout: the same pages, and on them the same lines at the same places.
import type { PdfPage } from "./read-pdf.ts";

interface Row {
  x: number;
  baseline: number;
  /** Each letter with the column where it is drawn and its style. */
  letters: string;
}

const segmenter = new Intl.Segmenter("vi");

// pdf.js does not return the spaces that are drawn. It works them out from the gaps, and
// cuts a line into parts where a gap is wider than 0.6 em, as in Courier New (0.6001).
// So the parts mean nothing, and only the letters and their columns are compared.
function rowsOf({ texts }: PdfPage): Row[] {
  const rows = Map.groupBy(texts, ({ baseline }) => Math.round(baseline * 20));
  return [...rows.values()]
    .map((row) => {
      const parts = row.toSorted((a, b) => a.x - b.x);
      const { x = NaN, baseline = NaN } = parts[0] ?? {};
      const letters = parts.flatMap((part) => {
        const column = Math.round((part.x - x) / (0.6 * part.fontSize));
        const style = (part.fontName.match(/Bold|Italic/g) ?? []).join("");
        return Array.from(segmenter.segment(part.text), ({ segment }, index) =>
          segment.trim() === ""
            ? []
            : [`${column + index}${segment}${style}`],
        ).flat();
      });
      return { x, baseline, letters: letters.join(" ") };
    })
    .sort((a, b) => a.baseline - b.baseline);
}

export function comparePdfs(one: PdfPage[], other: PdfPage[]): string[] {
  const problems: string[] = [];
  if (one.length !== other.length)
    problems.push(`${one.length} and ${other.length} pages`);
  const near = (a = NaN, b = NaN): boolean => Math.abs(a - b) <= 0.05;
  one.slice(0, other.length).forEach((page, index) => {
    const otherPage = other[index] as PdfPage;
    if (!near(page.width, otherPage.width) || !near(page.height, otherPage.height))
      problems.push(`page ${index + 1}: another paper size`);
    const [rows, otherRows] = [rowsOf(page), rowsOf(otherPage)];
    for (let i = 0; i < Math.max(rows.length, otherRows.length); i += 1) {
      const [a, b] = [rows[i], otherRows[i]];
      if (
        a?.letters === b?.letters &&
        near(a?.x, b?.x) &&
        near(a?.baseline, b?.baseline)
      )
        continue;
      problems.push(
        `page ${index + 1}: ${JSON.stringify(a)} and ${JSON.stringify(b)}`,
      );
      break;
    }
  });
  return problems;
}
