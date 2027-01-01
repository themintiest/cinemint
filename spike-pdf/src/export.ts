import { toBlocks } from "./blocks.ts";
import { readFont, type FontFiles } from "./font.ts";
import { pageGeometry, type PageSize } from "./page-geometry.ts";
import { findPageRanges, placePages } from "./paginate.ts";
import { renderPdf } from "./render.ts";
import type { ScreenplayElement } from "./screenplay.ts";

export interface Exported {
  pdf: string;
  pageCount: number;
  /** Pages where no page end keeps the rules. */
  brokenPages: number[];
  layoutSeconds: number;
  typstSeconds: number;
}

/** From the screenplay to a finished PDF. Nothing is written if the font is refused. */
export function exportPdf(
  screenplay: ScreenplayElement[],
  fontFiles: FontFiles,
  paper: PageSize,
  size: number,
  name: string,
): Exported {
  const startedAt = performance.now();
  const font = readFont(fontFiles);
  const page = pageGeometry(paper, size, font.characterWidthEm);
  const blocks = toBlocks(screenplay, page);
  const ranges = findPageRanges(blocks, page.linesPerPage);
  const pages = placePages(blocks, ranges);
  const missing = font.missingFrom(pages);
  if (missing.length > 0)
    throw new Error(`${font.family} cannot draw: ${missing.join(" ")}`);
  const laidOutAt = performance.now();
  const pdf = renderPdf(pages, page, font, name);
  return {
    pdf,
    pageCount: pages.length,
    brokenPages: ranges.flatMap((r, i) => (r.breaksRules ? [i + 1] : [])),
    layoutSeconds: (laidOutAt - startedAt) / 1000,
    typstSeconds: (performance.now() - laidOutAt) / 1000,
  };
}
