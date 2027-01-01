// Checks at 12pt that 25 (Parenthetical), 35 (Dialogue) and 60 (Action on Letter)
// characters stay on one line and one more wraps: in the finished PDF, and in a
// temporary HTML page that the installed Edge opens. Both in Courier New and Cinemint
// Mono, in all four styles.
/// <reference lib="dom" />
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual, promisify } from "node:util";
import { exportPdf } from "../src/export.ts";
import { cinemintMono, courierNew, type FontFiles } from "../src/font.ts";
import type { ElementType, Mark, ScreenplayElement } from "../src/screenplay.ts";
import { checkPages, type LayoutLine } from "./check-pages.ts";
import { readPdf } from "./read-pdf.ts";

interface Case {
  type: ElementType;
  /** Without the parentheses of a Parenthetical. */
  text: string;
  marks: Mark[];
  /** The lines as they must appear, written without any layout code. */
  lines: string[];
}

const limits = [
  { type: "parenthetical", count: 25, inches: 2.5 },
  { type: "dialogue", count: 35, inches: 3.5 },
  { type: "action", count: 60, inches: 6 },
] as const;
const styles: Mark[][] = [[], ["bold"], ["italic"], ["bold", "italic"]];

const cases = limits.flatMap(({ type, count }) =>
  styles.flatMap((marks): Case[] => {
    const isInParentheses = type === "parenthetical";
    const inside = count - (isInParentheses ? 2 : 0);
    const shown = (text: string): string =>
      isInParentheses ? `(${text})` : text;
    // Words of Vietnamese letters up to exactly the limit, with a last word of two.
    const words = `${"Mưa đổ trắng ngõ ".repeat(9).slice(0, inside - 3).trimEnd()} ờ`.padEnd(
      inside,
      "ế",
    );
    const space = words.lastIndexOf(" ");
    const open = isInParentheses ? "(" : "";
    const close = isInParentheses ? ")" : "";
    return [
      { type, marks, text: words, lines: [shown(words)] },
      {
        type,
        marks,
        text: `${words}ộ`,
        lines: [
          open + words.slice(0, space),
          `${words.slice(space + 1)}ộ${close}`,
        ],
      },
      // One long word is cut where the line is full.
      {
        type,
        marks,
        text: "ữ".repeat(inside),
        lines: [shown("ữ".repeat(inside))],
      },
      {
        type,
        marks,
        text: "ữ".repeat(inside + 1),
        lines: [
          open + "ữ".repeat(count - open.length),
          "ữ".repeat(isInParentheses ? 0 : 1) + close,
        ],
      },
    ];
  }),
);
for (const { type, count } of limits) {
  const lengths = cases.flatMap(({ type: other, lines }, index) =>
    other === type ? [[index % 4, lines.join("").length, lines.length]] : [],
  );
  for (const [variant = 0, length, lineCount] of lengths)
    if (
      lineCount !== (variant % 2) + 1 ||
      // The space at the line break is not counted.
      length !== count + [0, 0, 0, 1][variant]!
    )
      throw new Error(`Wrong test text for ${type}: ${variant} ${length}`);
}

let failed = false;
const compare = (what: string, lines: string[][]): void => {
  const wrong = cases.flatMap((expected, index) =>
    isDeepStrictEqual(lines[index], expected.lines)
      ? []
      : [
          `  FAILED ${expected.type} ${expected.marks.join(" ")}: ` +
            `${JSON.stringify(lines[index])} instead of ${JSON.stringify(expected.lines)}`,
        ],
  );
  failed ||= wrong.length > 0;
  console.log(
    `${what}: ${cases.length - wrong.length} of ${cases.length} texts break as expected`,
  );
  for (const message of wrong) console.log(message);
};

// ---- In the PDF ----

async function linesInPdf(fontFiles: FontFiles): Promise<string[][]> {
  const elements = cases.map(
    ({ type, text, marks }, index): ScreenplayElement => ({
      id: String(index),
      type,
      content: [{ text, marks }],
    }),
  );
  const name = `limits-${fontFiles.family}`.replaceAll(" ", "-");
  const { pdf } = exportPdf(elements, fontFiles, "Letter", 12, name);
  const layout = JSON.parse(
    readFileSync(pdf.replace(/pdf$/, "layout.json"), "utf8"),
  ) as LayoutLine[][];
  const { found, problems } = checkPages(
    elements,
    await readPdf(pdf),
    layout,
    "Letter",
    12,
    fontFiles.family,
  );
  if (problems.length > 0) {
    failed = true;
    console.log(problems);
  }
  // Only the order is taken from the PDF, so a wrong line moves all that follow.
  const rows = found.flat().map(({ text }) => text);
  return cases.map(({ lines }) => rows.splice(0, lines.length));
}

// ---- In Edge ----

const edge = [process.env["ProgramFiles(x86)"], process.env["ProgramFiles"]]
  .map((folder) => join(folder ?? "", "Microsoft/Edge/Application/msedge.exe"))
  .find((path) => existsSync(path));
if (edge === undefined) throw new Error("Edge is not installed.");

interface Measured {
  browser: string;
  /** The width of 1000 letters in pixels, for each style. */
  widths: number[];
  /** In boxes as wide as the count and a third of a character (spec 6.3). */
  lines: string[][];
  /** In boxes as wide as the real column. */
  linesInColumn: string[][];
}

// Runs in Edge. It reads where each letter is, after Edge has broken the lines.
function measure(): void {
  const linesOf = (box: Element): string[] => {
    const lines: { middle: number; text: string }[] = [];
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      for (let index = 0; index < text.length; index += 1) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const { top, bottom } = range.getBoundingClientRect();
        const middle = (top + bottom) / 2;
        const last = lines.at(-1);
        if (last && Math.abs(last.middle - middle) < 8)
          last.text += text[index];
        else lines.push({ middle, text: text[index] ?? "" });
      }
    }
    return lines.map(({ text }) => text.trim());
  };
  const all = (selector: string): Element[] => [
    ...document.querySelectorAll(selector),
  ];
  void document.fonts.ready.then(() => {
    const result = {
      browser: navigator.userAgent,
      widths: all(".width").map((e) => e.getBoundingClientRect().width),
      lines: all(".count").map(linesOf),
      linesInColumn: all(".column").map(linesOf),
    };
    document.body.textContent = `RESULT${encodeURIComponent(JSON.stringify(result))}END`;
  });
}

function html({ family, folder, files }: FontFiles): string {
  const styleOf = (marks: Mark[]): string =>
    `font-weight:${marks.includes("bold") ? 700 : 400};` +
    `font-style:${marks.includes("italic") ? "italic" : "normal"}`;
  // Courier New is the one installed in Windows; Cinemint Mono is not installed.
  const faces =
    family === courierNew.family
      ? ""
      : files
          .map((file, index) => {
            const data = readFileSync(join(folder, file)).toString("base64");
            return `@font-face{font-family:"${family}";src:url(data:font/ttf;base64,${data});${styleOf(styles[index] ?? [])}}`;
          })
          .join("\n");
  const boxes = (kind: string, widthOf: (type: ElementType) => string) =>
    cases
      .map(({ type, text, marks }) => {
        const styled = `<span style="${styleOf(marks)}">${text}</span>`;
        return type === "parenthetical"
          ? `<div class="${kind} later" style="width:${widthOf(type)}">(${styled})</div>`
          : `<div class="${kind}" style="width:${widthOf(type)}">${styled}</div>`;
      })
      .join("\n");
  const limitOf = (type: ElementType) =>
    limits.find((limit) => limit.type === type)!;
  return `<!doctype html><meta charset="utf-8"><style>
${faces}
body{font:12pt/1 "${family}",serif;font-variant-ligatures:none}
div{box-sizing:border-box;white-space:pre-wrap;overflow-wrap:break-word;margin-bottom:12pt}
.later{padding-left:7.2pt;text-indent:-7.2pt}
</style>
${styles.map((marks) => `<span class="width" style="white-space:pre;${styleOf(marks)}">${"ế".repeat(1000)}</span><br>`).join("\n")}
${boxes("count", (type) => `${(limitOf(type).count + 1 / 3) * 7.2}pt`)}
${boxes("column", (type) => `${limitOf(type).inches}in`)}
<script>${measure.toString()}; measure();</script>`;
}

async function measureInEdge(fontFiles: FontFiles): Promise<Measured> {
  const folder = mkdtempSync(join(tmpdir(), "cinemint-edge-"));
  try {
    const page = join(folder, "limits.html");
    writeFileSync(page, html(fontFiles));
    const { stdout } = await promisify(execFile)(
      edge ?? "",
      [
        "--headless=new",
        "--no-first-run",
        "--disable-extensions",
        `--user-data-dir=${join(folder, "profile")}`,
        "--virtual-time-budget=5000",
        "--dump-dom",
        pathToFileURL(page).href,
      ],
      { maxBuffer: 2 ** 28, timeout: 60_000 },
    );
    const result = /RESULT(.*?)END/.exec(stdout)?.[1];
    if (result === undefined) throw new Error("Edge measured nothing.");
    return JSON.parse(decodeURIComponent(result)) as Measured;
  } finally {
    // Edge can hold its files for a moment after it has closed.
    rmSync(folder, { recursive: true, maxRetries: 20, retryDelay: 250 });
  }
}

// ---- Both fonts ----

const results = await Promise.all(
  [courierNew, cinemintMono].map(async (font) => ({
    font,
    inPdf: await linesInPdf(font),
    inEdge: await measureInEdge(font),
  })),
);
// The width of a letter in the font file, at 12pt or 16 pixels. It shows which font Edge
// really used, as the two differ.
const unitsWide: Record<string, number> = {
  "Courier New": 1229,
  "Cinemint Mono": 1228,
};
for (const { font, inPdf, inEdge } of results) {
  console.log(`\n${font.family}, ${/Edg\/\S+/.exec(inEdge.browser)?.[0]}`);
  compare("PDF", inPdf);
  compare("Edge", inEdge.lines);

  const width = ((unitsWide[font.family] ?? NaN) / 2048) * 16 * 1000;
  const isThisFont =
    inEdge.widths.length === 4 &&
    inEdge.widths.every((measured) => Math.abs(measured - width) < 1);
  if (!isThisFont) failed = true;
  console.log(
    `${isThisFont ? "" : "FAILED "}1000 letters in Edge: ${inEdge.widths.join(", ")} px, in the font file ${width} px`,
  );

  // Why the box must come from the count: the real column is too narrow in Courier New.
  const [fits, all] = limits.reduce(
    ([fitting, total], { type }) => {
      const isFull = (index: number): boolean =>
        cases[index]?.type === type && cases[index].lines.length === 1;
      const full = inEdge.linesInColumn.filter((_, index) => isFull(index));
      return [
        fitting + full.filter((lines) => lines.length === 1).length,
        total + full.length,
      ];
    },
    [0, 0],
  );
  console.log(
    `In boxes of exactly 2.5, 3.5 and 6 inches, ${fits} of ${all} full lines stay on one line`,
  );
}
if (failed) process.exitCode = 1;
else console.log("\nAll checks passed.");
