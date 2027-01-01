// Exports the page-break sample in both fonts, on both papers, at the three sizes of
// spike B.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { breakSample } from "./break-situations.ts";
import { exportPdf } from "./export.ts";
import { cinemintMono, courierNew } from "./font.ts";

const out = join(import.meta.dirname, "..", "out");
mkdirSync(out, { recursive: true });
const screenplay = breakSample();
const saveScreenplay = (name: string): void =>
  writeFileSync(join(out, name), JSON.stringify(screenplay));
// Saved again at the end, to check that the export changes nothing in it.
saveScreenplay("screenplay-before.json");
// If the export stops, `pnpm check:pages` must not find the PDFs of an earlier one.
for (const file of readdirSync(out))
  if (/^(Courier-New|Cinemint-Mono)-.*\.pdf$/.test(file)) rmSync(join(out, file));

for (const font of [courierNew, cinemintMono]) {
  for (const paper of ["A4", "Letter"] as const) {
    for (const size of [11, 12, 14]) {
      const name = `${font.family} ${paper} ${size}`.replaceAll(" ", "-");
      const { pageCount, brokenPages, layoutSeconds, typstSeconds } = exportPdf(
        screenplay,
        font,
        paper,
        size,
        name,
      );
      console.log(
        `${name}: ${pageCount} pages in ${(layoutSeconds + typstSeconds).toFixed(2)} s` +
          ` (layout ${layoutSeconds.toFixed(2)} s, Typst ${typstSeconds.toFixed(2)} s)`,
      );
      if (brokenPages.length > 0)
        console.log(
          `  No break keeps the rules on page ${brokenPages.join(", ")}`,
        );
    }
  }
}
saveScreenplay("screenplay-after.json");
