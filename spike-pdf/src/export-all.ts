// Exports the page-break sample on both papers at the three sizes of spike B.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toBlocks } from "./blocks.ts";
import { breakSample } from "./break-situations.ts";
import { readFont } from "./font.ts";
import { pageGeometry } from "./page-geometry.ts";
import { findPageRanges, placePages } from "./paginate.ts";
import { renderPdf } from "./render.ts";

const out = join(import.meta.dirname, "..", "out");
mkdirSync(out, { recursive: true });
const screenplay = breakSample();
const saveScreenplay = (name: string): void =>
  writeFileSync(join(out, name), JSON.stringify(screenplay));
// Saved again at the end, to check that the export changes nothing in it.
saveScreenplay("screenplay-before.json");

for (const paper of ["A4", "Letter"] as const) {
  for (const size of [11, 12, 14]) {
    const startedAt = performance.now();
    const font = readFont();
    const page = pageGeometry(paper, size, font.characterWidthEm);
    const blocks = toBlocks(screenplay, page);
    const ranges = findPageRanges(blocks, page.linesPerPage);
    const pages = placePages(blocks, ranges);
    const missing = font.missingFrom(pages);
    if (missing.length > 0)
      throw new Error(`The font cannot draw: ${missing.join(" ")}`);
    const laidOutAt = performance.now();
    renderPdf(pages, page, `${paper}-${size}`);
    const finishedAt = performance.now();

    const seconds = (from: number, to: number): string =>
      `${((to - from) / 1000).toFixed(2)} s`;
    console.log(
      `${paper} ${size}pt: ${pages.length} pages in ${seconds(startedAt, finishedAt)}` +
        ` (layout ${seconds(startedAt, laidOutAt)}, Typst ${seconds(laidOutAt, finishedAt)})`,
    );
    const broken = ranges.flatMap((r, i) => (r.breaksRules ? [i + 1] : []));
    if (broken.length > 0)
      console.log(`  No break keeps the rules on page ${broken.join(", ")}`);
  }
}
saveScreenplay("screenplay-after.json");
