import { parseArgs } from "node:util";
import { exportPdf } from "./export.ts";
import { cinemintMono } from "./font.ts";
import { sampleScreenplay } from "./sample.ts";

const { values } = parseArgs({
  options: { scenes: { type: "string", default: "6" } },
});
const sceneCount = Number(values.scenes);
if (!Number.isInteger(sceneCount) || sceneCount < 1) {
  throw new Error("--scenes needs a whole number from 1.");
}

const { pdf, pageCount } = exportPdf(
  sampleScreenplay(sceneCount),
  cinemintMono,
  "A4",
  12,
  "sample",
);
console.log(`${sceneCount} scenes, ${pageCount} pages: ${pdf}`);
