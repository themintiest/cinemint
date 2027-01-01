import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pageGeometry } from "./page-geometry.ts";
import type { Page } from "./paginate.ts";
import { checkPrintFont, printFonts } from "./print-fonts.ts";
import { dualDialoguePage, fontPage, ordinaryPage } from "./print-samples.ts";
import { toDrawing } from "./render.ts";

// The labels and the bar that shows whether the printer kept the size.
const scaleBarText = "10 cm";

// 0.600 em, which every font here has after rounding; `checkPrintFont` confirms it.
const page = pageGeometry("A4", 12, 0.6);
const defaultFamily = "Courier New";

const samples: { family: string; sample: Page }[] = [
  ...printFonts.map(({ family }) => ({
    family,
    sample: fontPage(family, page),
  })),
  { family: defaultFamily, sample: ordinaryPage(defaultFamily, page) },
  { family: defaultFamily, sample: dualDialoguePage(defaultFamily, page) },
];

const drawings = samples.map(({ family, sample }) => ({
  ...toDrawing([sample], page),
  fontFamily: family,
}));

for (const font of printFonts) {
  const text = drawings
    .filter(({ fontFamily }) => fontFamily === font.family)
    .flatMap(({ pages }) => pages.flat())
    .flatMap(({ spans }) => spans.map((span) => span.text))
    .join("");
  checkPrintFont(font, text + scaleBarText);
}

const root = join(import.meta.dirname, "..");
mkdirSync(join(root, "out"), { recursive: true });
writeFileSync(
  join(root, "out", "print-samples.json"),
  JSON.stringify({ scaleBarText, drawings }),
);
const pdf = join(root, "out", "print-samples.pdf");
execFileSync(
  join(root, ".typst", "typst.exe"),
  [
    ...["compile", "--root", root, "--ignore-system-fonts"],
    ...printFonts.flatMap(({ folder }) => ["--font-path", folder]),
    ...[join(root, "src", "print-samples.typ"), pdf],
  ],
  { stdio: "inherit" },
);
console.log(`${samples.length} pages: ${pdf}`);
