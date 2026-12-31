import { parseArgs } from "node:util";
import { toBlocks } from "./blocks.ts";
import { readFont } from "./font.ts";
import { pageGeometry } from "./page-geometry.ts";
import { paginate } from "./paginate.ts";
import { renderPdf } from "./render.ts";
import { sampleScreenplay } from "./sample.ts";

const { values } = parseArgs({
  options: { scenes: { type: "string", default: "6" } },
});
const sceneCount = Number(values.scenes);
if (!Number.isInteger(sceneCount) || sceneCount < 1) {
  throw new Error("--scenes needs a whole number from 1.");
}

const font = readFont();
const page = pageGeometry("A4", 12, font.characterWidthEm);
const pages = paginate(
  toBlocks(sampleScreenplay(sceneCount), page),
  page.linesPerPage,
);
const missing = font.missingFrom(pages);
if (missing.length > 0)
  throw new Error(`The font cannot draw: ${missing.join(" ")}`);
const pdf = renderPdf(pages, page);
console.log(`${sceneCount} scenes, ${pages.length} pages: ${pdf}`);
