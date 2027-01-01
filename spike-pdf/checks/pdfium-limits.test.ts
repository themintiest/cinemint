// What PDFium copies wrongly although the PDF is right (spec 6.4). A small PDF has one
// example of each, and everything that is only similar must still fail.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { exportPdf } from "../src/export.ts";
import { cinemintMono, courierNew } from "../src/font.ts";
import type { ElementType, ScreenplayElement } from "../src/screenplay.ts";
import { checkPages, type LayoutLine, type ShownRow } from "./check-pages.ts";
import {
  compareText,
  readWithMupdf,
  readWithPdfium,
  type ExactPage,
  type TextReport,
} from "./check-text.ts";
import { readPdf } from "./read-pdf.ts";

const elements = (
  [
    ["action", "Mưa.  Gió."],
    ["action", "Bà\u00a0Hường."],
    // Interrupted speech, before each kind of element that can follow it.
    ["character", "Lan"],
    ["dialogue", "Không phải-"],
    ["character", "Minh"],
    ["dialogue", "Anh biết--"],
    ["character", "Lan"],
    ["dialogue", "Nhưng mà-"],
    ["action", "Im lặng."],
    ["character", "Minh"],
    ["dialogue", "Em đừng--"],
    ["action", "Cửa mở."],
    ["character", "Lan"],
    ["dialogue", "Nghe này-"],
    ["parenthetical", "khẽ"],
    ["dialogue", "Đi thôi-"],
    ["transition", "Cắt sang:"],
    ["character", "Lan"],
    ["dialogue", "Chờ đã-"],
    // On a page of its own, as the Transition above reaches the right margin.
    ["sceneHeading", "Int. Nhà"],
    ["action", "Mưa."],
  ] satisfies [ElementType, string][]
).map(
  ([type, text], index): ScreenplayElement => ({
    id: String(index),
    type,
    content: [{ text }],
    ...(type === "sceneHeading" ? { pageBreakBefore: true } : {}),
  }),
);

const copiedText = (isCourierNew: boolean): string[] => [
  "Mưa. Gió.",
  isCourierNew ? "Bà Hường." : "Bà\u00a0Hường.",
  "LAN",
  "Không phải\ufffeMINH",
  "Anh biết--",
  "LAN",
  "Nhưng mà\ufffeIm lặng.",
  "MINH",
  "Em đừng--",
  "Cửa mở.",
  "LAN",
  // Nothing is lost before a "(" and at the end of a page.
  "Nghe này-",
  "(khẽ)",
  "Đi thôi\ufffeCẮT SANG:",
  "LAN",
  "Chờ đã-",
];

for (const fontFiles of [courierNew, cinemintMono]) {
  const { family } = fontFiles;
  test(`${family}: PDFium copies exactly this, and MuPDF confirms the PDF`, async () => {
    const { pdf } = exportPdf(
      elements,
      fontFiles,
      "A4",
      12,
      `pdfium-limits-${family}`.replaceAll(" ", "-"),
    );
    const { problems, expected, found } = checkPages(
      elements,
      await readPdf(pdf),
      JSON.parse(
        readFileSync(pdf.replace(/pdf$/, "layout.json"), "utf8"),
      ) as LayoutLine[][],
      "A4",
      12,
      family,
    );
    assert.deepEqual(problems, []);

    const copied = await readWithPdfium(pdf);
    const isCourierNew = fontFiles === courierNew;
    assert.deepEqual(copied, [
      copiedText(isCourierNew).join("\r\n"),
      "2.\r\n1 INT. NHÀ\r\n1\r\nMưa.",
    ]);

    const exact = readWithMupdf(pdf, 12);
    const compare = (pages: ExactPage[]): TextReport =>
      compareText(expected, copied, found, pages, family);
    const report = compare(exact);
    assert.deepEqual(report.problems, []);
    assert.deepEqual(report.leftOut, []);
    assert.deepEqual(
      report.accepted.map((text) => text.replace(/^.*: /, "")),
      [
        "several spaces became one",
        ...(isCourierNew ? ["a non-breaking space became a normal one"] : []),
        "a hyphen and its line break were lost",
        "a hyphen and its line break were lost",
        "a hyphen and its line break were lost",
        "a scene number has its own line",
      ],
    );

    // Without the second reader, none of them is accepted.
    assert.equal(compare([]).problems.length, 2);
    for (const place of report.accepted) {
      const [page = 0, row = 0] = (place.match(/\d+/g) ?? []).map(
        (number) => Number(number) - 1,
      );
      const wrong = exact.map(({ rows, widthUsed }, index) => {
        const changed = new Map(rows);
        if (index === page) changed.set(row, `${rows.get(row)}.`);
        return { rows: changed, widthUsed };
      });
      assert.equal(compare(wrong).problems.length, 1, place);
    }
  });
}

/** Compares lines as if PDFium had copied them, and the PDF had the right ones. */
function accepts(
  lines: string[],
  copied: string[],
  { family = "Courier New", widthUsed = 0.3 } = {},
): boolean {
  const rows: ShownRow[] = lines.map((text, row) => ({ row, x: 108, text }));
  const exact = {
    rows: new Map(rows.map(({ row, text }) => [row, text])),
    widthUsed,
  };
  const pdfium = [copied.join("\r\n")];
  return (
    compareText([rows], pdfium, [rows], [exact], family).problems.length === 0
  );
}

test("the accepted cases, as texts", () => {
  assert.ok(accepts(["xe-", "lửa"], ["xe\ufffelửa"]));
  assert.ok(accepts(["a-", "b-", "c"], ["a\ufffeb\ufffec"]));
  assert.ok(accepts(["a   b  c"], ["a b c"]));
  assert.ok(
    accepts(["1 INT. NHÀ 1"], ["1 INT. NHÀ", "1"], { widthUsed: 0.49 }),
  );
  assert.ok(accepts(["a\u00a0b"], ["a b"]));
});

const similar: Record<string, Parameters<typeof accepts>> = {
  "a lost hyphen without the join": [["xe-", "lửa"], ["xe", "lửa"]],
  "a join without U+FFFE": [["xe-", "lửa"], ["xelửa"]],
  "a join where a hyphen stays": [["xe-", "lửa"], ["xe-lửa"]],
  "a join after two hyphens": [["xe--", "lửa"], ["xe-\ufffelửa"]],
  "a join after a space and a hyphen": [["xe -", "lửa"], ["xe \ufffelửa"]],
  "a join before a parenthesis": [["xe-", "(khẽ)"], ["xe\ufffe(khẽ)"]],
  "a join without a hyphen": [["xe", "lửa"], ["xe\ufffelửa"]],
  "a hyphen inside a line": [["xe-lửa"], ["xe\ufffelửa"]],
  "a join with a wrong letter": [["xe-", "lửa"], ["xe\ufffelưa"]],
  "a join that loses the next line": [["xe-", "lửa", "a"], ["xe\ufffea"]],
  "no space left of two": [["a  b"], ["ab"]],
  "two spaces left of three": [["a   b"], ["a  b"]],
  "two spaces that were one": [["a b"], ["a  b"]],
  "several spaces and a wrong letter": [["a  bề"], ["a bê"]],
  "a scene number on a page with wide lines": [
    ["1 INT. NHÀ 1"],
    ["1 INT. NHÀ", "1"],
    { widthUsed: 0.5 },
  ],
  "a scene number of two digits": [["12 INT. NHÀ 12"], ["12 INT. NHÀ", "12"]],
  "a lost scene number": [["1 INT. NHÀ 1"], ["1 INT. NHÀ"]],
  "another scene number": [["1 INT. NHÀ 1"], ["1 INT. NHÀ", "2"]],
  "the left scene number": [["1 INT. NHÀ 1"], ["1", "INT. NHÀ 1"]],
  "a number that is part of the text": [["Phòng 1"], ["Phòng", "1"]],
  "a non-breaking space in Cinemint Mono": [
    ["a\u00a0b"],
    ["a b"],
    { family: "Cinemint Mono" },
  ],
  "a lost non-breaking space": [["a\u00a0b"], ["ab"]],
  "a normal space that became non-breaking": [["a b"], ["a\u00a0b"]],
};
for (const [what, example] of Object.entries(similar))
  test(`still fails: ${what}`, () => assert.ok(!accepts(...example)));
