// Runs the checking script on the six exports and shows what the sample met.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkPages,
  checkStored,
  checkTable,
  type LayoutLine,
  type SourceElement,
} from "./check-pages.ts";
import { readPdf } from "./read-pdf.ts";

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

let failed = false;
const fail = (message: string): void => {
  failed = true;
  console.log(`  FAILED ${message}`);
};

const screenplay = read("screenplay-before.json");
for (const { rule, message } of checkStored(
  screenplay,
  read("screenplay-after.json"),
))
  fail(`${rule}: ${message}`);
const elements = JSON.parse(screenplay) as SourceElement[];

const counts: Record<string, Record<string, number>> = {};
for (const paper of ["A4", "Letter"]) {
  for (const size of [11, 12, 14]) {
    const name = `${paper}-${size}`;
    const pdf = await readPdf(join(out, `${name}.pdf`));
    const layout = JSON.parse(read(`${name}.layout.json`)) as LayoutLine[][];
    const report = checkPages(elements, pdf, layout, paper, size);
    checkTable(report, paper, size);
    console.log(
      `${name}: ${report.pageCount} pages, ${report.problems.length} problems`,
    );
    for (const { rule, page, message } of report.problems.slice(0, 15))
      fail(`page ${page}, ${rule}: ${message}`);
    for (const situation of required)
      if (!report.met.has(situation)) fail(`never met: ${situation}`);
    for (const [situation, count] of report.met)
      (counts[situation] ??= {})[name] = count;
  }
}
console.table(counts);
if (failed) process.exitCode = 1;
