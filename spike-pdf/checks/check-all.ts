// Checks the twelve exports: the rules of spec 6.3, the copied text, the embedded fonts,
// and that both fonts give the same pages.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  isMainThread,
  parentPort,
  Worker,
  workerData,
} from "node:worker_threads";
import {
  checkPages,
  checkStored,
  checkTable,
  type LayoutLine,
  type ShownRow,
  type SourceElement,
} from "./check-pages.ts";
import { checkFonts } from "./check-fonts.ts";
import { compareText, readWithMupdf, readWithPdfium } from "./check-text.ts";
import { comparePdfs } from "./compare-pdfs.ts";
import { readPdf, type PdfPage } from "./read-pdf.ts";

const out = join(import.meta.dirname, "..", "out");
const read = (name: string): string => readFileSync(join(out, name), "utf8");

// Situations that must be met in every export, or passing would prove nothing.
const required = [
  "Scene Heading ends a page",
  "Subheader, Special or Shot ends a page",
  "Character ends a page",
  "two lines after the name",
  "Parenthetical ends a page",
  "Transition starts a page",
  "two lines of Action",
  "two lines of speech on the new page",
  "no room for (MORE)",
  "cut Action",
  "cut speech",
  "cut speech, name has an extension",
  "cut speech, name already has (CONT'D)",
  "cut speech, repeated name takes two lines",
  "cut speech without a name",
  "cut before a Parenthetical",
  "cut inside a sentence",
  "speech on three pages or more",
  "whole speech moved",
  "page ends between Scene Headings",
  "page ends between Shots, Subheaders or Specials",
  "page ends between two types of Shot, Subheader or Special",
  "manual page break",
  "manual page break right after the name",
  "manual page break against a rule",
  "manual page break in a speech",
];

// Written here again, so that a wrong file in the export is found.
const fontFiles: Record<string, string[]> = {
  "Courier New": ["cour", "courbd", "couri", "courbi"].map((name) =>
    join(process.env["SystemRoot"] ?? "C:\\Windows", "Fonts", `${name}.ttf`),
  ),
  "Cinemint Mono": ["Regular", "Bold", "Italic", "BoldItalic"].map((style) =>
    join(
      import.meta.dirname,
      `../../assets/fonts/cinemint-mono/CinemintMono-${style}.ttf`,
    ),
  ),
};

interface Result {
  name: string;
  output: string[];
  failed: boolean;
  met: Map<string, number>;
}

const screenplay = read("screenplay-before.json");

/** Checks one paper and size in both fonts. */
async function checkBoth(paper: string, size: number): Promise<Result> {
  const elements = JSON.parse(screenplay) as SourceElement[];
  const output: string[] = [];
  let failed = false;
  const fail = (messages: string[]): void => {
    failed ||= messages.length > 0;
    output.push(...messages.slice(0, 15).map((text) => `  FAILED ${text}`));
  };
  const both: { pdf: PdfPage[]; expected: ShownRow[][] }[] = [];
  let met = new Map<string, number>();

  for (const [family, files] of Object.entries(fontFiles)) {
    const name = `${family} ${paper} ${size}`.replaceAll(" ", "-");
    const path = join(out, `${name}.pdf`);
    const pdf = await readPdf(path);
    const layout = JSON.parse(read(`${name}.layout.json`)) as LayoutLine[][];
    const report = checkPages(elements, pdf, layout, paper, size, family);
    checkTable(report, paper, size);
    const text = compareText(
      report.expected,
      await readWithPdfium(path),
      report.found,
      readWithMupdf(path, size),
      family,
    );
    const fonts = await checkFonts(path, files);
    if (fonts.letters.size !== files.length)
      fonts.problems.push(`${fonts.letters.size} styles instead of four`);

    const lineCount = report.expected.flat().length;
    output.push(
      `${name}: ${report.pageCount} pages, ${lineCount} lines, ` +
        `${text.leftOut.length} repeated lines left out by PDFium, ` +
        `${text.accepted.length} other accepted differences`,
      `  letters checked: ${[...fonts.letters].map((entry) => entry.join(" ")).join(", ")}`,
    );
    fail(
      report.problems.map((p) => `page ${p.page}, ${p.rule}: ${p.message}`),
    );
    fail(text.problems.map((problem) => `text, ${problem}`));
    fail(fonts.problems.map((problem) => `fonts, ${problem}`));
    fail(
      required
        .filter((situation) => !report.met.has(situation))
        .map((situation) => `never met: ${situation}`),
    );
    both.push({ pdf, expected: report.expected });
    met = report.met;
  }

  const [one, other] = both;
  if (!one || !other) throw new Error("Two fonts are needed.");
  const differences = comparePdfs(one.pdf, other.pdf);
  // The copied text was compared with these lines above, in each font.
  if (!isDeepStrictEqual(one.expected, other.expected))
    differences.push("the lines that each page has to show");
  output.push(`  ${differences.length} differences between the two fonts`);
  fail(differences.map((difference) => `the fonts differ, ${difference}`));
  return { name: `${paper}-${size}`, output, failed, met };
}

if (isMainThread) {
  const stored = checkStored(screenplay, read("screenplay-after.json"));
  for (const { rule, message } of stored)
    console.log(`FAILED ${rule}: ${message}`);

  const results = await Promise.all(
    ["A4", "Letter"]
      .flatMap((paper) => [11, 12, 14].map((size) => [paper, size]))
      .map(
        (combination) =>
          new Promise<Result>((resolve, reject) => {
            new Worker(new URL(import.meta.url), { workerData: combination })
              .once("message", resolve)
              .once("error", reject);
          }),
      ),
  );
  const counts: Record<string, Record<string, number>> = {};
  for (const { name, output, met } of results) {
    console.log(output.join("\n"));
    for (const [situation, count] of met)
      (counts[situation] ??= {})[name] = count;
  }
  console.table(counts);
  if (stored.length > 0 || results.some(({ failed }) => failed))
    process.exitCode = 1;
  else console.log("All checks passed.");
} else {
  const [paper, size] = workerData as [string, number];
  parentPort?.postMessage(await checkBoth(paper, size));
}
