// Shows that the checks of text, fonts and equal pages fail on a PDF that is wrong on
// purpose, and that a font that forbids embedding stops the export.
import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { toBlocks } from "../src/blocks.ts";
import { exportPdf } from "../src/export.ts";
import {
  cinemintMono,
  courierNew,
  readFont,
  type FontFiles,
  type MonospaceFont,
} from "../src/font.ts";
import { pageGeometry } from "../src/page-geometry.ts";
import { paginate, type Page } from "../src/paginate.ts";
import { renderPdf, toLayout } from "../src/render.ts";
import type { ElementType, ScreenplayElement } from "../src/screenplay.ts";
import { checkFonts } from "./check-fonts.ts";
import { checkPages } from "./check-pages.ts";
import { compareText, readWithPdfium, type TextReport } from "./check-text.ts";
import { comparePdfs } from "./compare-pdfs.ts";
import { readPdf } from "./read-pdf.ts";

const name = `wrong-text-${process.pid}`;
const out = join(import.meta.dirname, "..", "out");
const temporary = mkdtempSync(join(tmpdir(), "cinemint-font-"));
after(() => {
  rmSync(temporary, { recursive: true });
  for (const end of ["pdf", "json", "layout.json"])
    rmSync(join(out, `${name}.${end}`), { force: true });
});

const elements = (
  [
    ["sceneHeading", "Int. Nhà ông Khuê - Đêm"],
    ["action", "Gió thổi.\nGió thổi.\nMưa rơi ướt cả hiên nhà."],
    ["character", "Thủy"],
    // Exactly 35 characters.
    ["dialogue", "Không ai nói với anh chuyện này cả."],
    // PDFium puts a scene number of one digit on a line of its own where all lines of
    // the page are short, so this one is long.
    ["action", "Cánh cửa gỗ khép lại sau lưng người đàn bà. Gió lùa qua khe."],
  ] satisfies [ElementType, string][]
).map(
  ([type, text], index): ScreenplayElement => ({
    id: String(index),
    type,
    content: [{ text }],
  }),
);
const pathsOf = ({ folder, files }: FontFiles): string[] =>
  files.map((file) => join(folder, file));
const layOut = (characterWidthEm = 0.6): Page[] => {
  const a4 = pageGeometry("A4", 12, characterWidthEm);
  return paginate(toBlocks(elements, a4), a4.linesPerPage);
};
const draw = (pages: Page[], font: MonospaceFont): string =>
  renderPdf(pages, pageGeometry("A4", 12, 0.6), font, name);

type Change = (text: string) => string[];
const changeLines = (change: Change): Page[] =>
  layOut().map((page) => ({
    ...page,
    lines: page.lines.flatMap((line) =>
      change(line.spans.map(({ text }) => text).join("")).map((text, index) => ({
        ...line,
        row: line.row + index,
        spans: [{ text, marks: line.spans[0]?.marks ?? [] }],
      })),
    ),
  }));

for (const fontFiles of [courierNew, cinemintMono]) {
  const { family } = fontFiles;
  const font = readFont(fontFiles);
  const textOf = async (pages: Page[]): Promise<TextReport> => {
    const pdf = draw(pages, font);
    const { expected, found } = checkPages(
      elements,
      await readPdf(pdf),
      toLayout(layOut()),
      "A4",
      12,
      family,
    );
    return compareText(expected, await readWithPdfium(pdf), found);
  };

  test(`${family}: correct text passes, also a repeated line`, async () => {
    assert.deepEqual((await textOf(layOut())).problems, []);
  });

  const only =
    (line: string, ...instead: string[]): Change =>
    (text) =>
      text === line ? instead : [text];
  let repeats = 0;
  const wrong: [string, Change][] = [
    ["another tone mark", only("Mưa rơi ướt cả hiên nhà.", "Mưa rời ướt cả hiên nhà.")],
    ["another vowel", only("THỦY", "THŨY")],
    ["letters that are not in NFC", (text) => [text.normalize("NFD")]],
    ["a lost space", only("Gió thổi.", "Gióthổi.")],
    ["a lost line", only("Mưa rơi ướt cả hiên nhà.")],
    [
      "a repeated line that is not in the PDF",
      (text) => (text === "Gió thổi." && ++repeats > 1 ? [] : [text]),
    ],
    ["a line too much", only("THỦY", "THỦY", "THỦY")],
    ["another line break", only("Mưa rơi ướt cả hiên nhà.", "Mưa rơi ướt cả", "hiên nhà.")],
  ];
  for (const [what, change] of wrong)
    test(`${family}: ${what} fails`, async () => {
      assert.notDeepEqual((await textOf(changeLines(change))).problems, []);
    });
}

// What PDFium copies wrongly although the PDF is right, as pdf.js confirms. Only the owner
// can accept these, so the comparison has to report them. The sample has none of them.
const wrongInPdfium: [string, ScreenplayElement["type"], string, string[]][] = [
  [
    "a hyphen after a word at the end of a line, with the line break",
    "action",
    "Cánh cửa gỗ khép lại sau lưng người đàn bà.\nKhông phải-\nMưa.",
    ["Cánh cửa gỗ khép lại sau lưng người đàn bà.", "Không phải\ufffeMưa."],
  ],
  [
    "the second of two spaces",
    "action",
    "Mưa.  Gió.",
    ["Mưa. Gió."],
  ],
  [
    "the place of a scene number of one digit where all lines are short",
    "sceneHeading",
    "Int. Nhà\nSân",
    ["1 INT. NHÀ", "1", "SÂN"],
  ],
];
for (const fontFiles of [courierNew, cinemintMono])
  for (const [what, type, text, copied] of wrongInPdfium)
    test(`${fontFiles.family}: PDFium loses ${what}`, async () => {
      const element = { id: "0", type, content: [{ text }] };
      const { pdf } = exportPdf([element], fontFiles, "A4", 12, name);
      const { problems, expected, found } = checkPages(
        [element],
        await readPdf(pdf),
        toLayout(
          paginate(
            toBlocks([element], pageGeometry("A4", 12, 0.6)),
            pageGeometry("A4", 12, 0.6).linesPerPage,
          ),
        ),
        "A4",
        12,
        fontFiles.family,
      );
      assert.deepEqual(problems, []);
      const pages = await readWithPdfium(pdf);
      assert.deepEqual(pages, [copied.join("\r\n")]);
      assert.equal(compareText(expected, pages, found).problems.length, 1);
    });

// Courier New has one glyph for both. Typst then marks the non-breaking space with
// ActualText, so the PDF is right, but PDFium copies a normal space.
test("PDFium can lose a non-breaking space in Courier New", async () => {
  const a4 = pageGeometry("A4", 12, 0.6);
  for (const [text, inCourierNew] of [
    ["Mưa rơi. Bà\u00a0Hường.", "Mưa rơi. Bà Hường."],
    // Nothing is lost where it is the first of the two in the PDF.
    ["Bà\u00a0Hường. Mưa rơi.", "Bà\u00a0Hường. Mưa rơi."],
  ] as const)
    for (const fontFiles of [courierNew, cinemintMono]) {
      const element: ScreenplayElement = {
        id: "0",
        type: "action",
        content: [{ text }],
      };
      const { pdf } = exportPdf([element], fontFiles, "A4", 12, name);
      const copied = await readWithPdfium(pdf);
      const isCourierNew = fontFiles === courierNew;
      assert.deepEqual(copied, [isCourierNew ? inCourierNew : text]);
      const { expected, found } = checkPages(
        [element],
        await readPdf(pdf),
        toLayout(paginate(toBlocks([element], a4), a4.linesPerPage)),
        "A4",
        12,
        fontFiles.family,
      );
      const { problems } = compareText(expected, copied, found);
      assert.equal(problems.length, copied[0] === text ? 0 : 1);
    }
});

test("only a line that repeats the one above may be missing", () => {
  const row = (line: number, text: string) => ({ row: line, x: 108, text });
  const lines = [row(0, "Gió."), row(1, "Gió."), row(2, "Mưa.")];
  const leftOut = ["Gió.\r\nMưa."];
  assert.deepEqual(compareText([lines], leftOut, [lines]), {
    problems: [],
    leftOut: ['page 1, line 2: "Gió."'],
  });
  const fails = (
    expected: typeof lines,
    pdfium: string[],
    secondReader = expected,
  ): void =>
    assert.equal(
      compareText([expected], pdfium, [secondReader]).problems.length,
      1,
    );
  // The second reader does not find it either.
  fails(lines, leftOut, [row(0, "Gió."), row(2, "Mưa.")]);
  // A line that repeats nothing.
  fails(lines, ["Gió.\r\nGió."]);
  // A blank line between them, or another place on the line.
  fails([row(0, "Gió."), row(2, "Gió.")], ["Gió."]);
  fails([row(0, "Gió."), { ...row(1, "Gió."), x: 180 }], ["Gió."]);
});

test("a wrong font in the PDF is found", async () => {
  const pdf = draw(layOut(), readFont(cinemintMono));
  assert.deepEqual((await checkFonts(pdf, pathsOf(cinemintMono))).problems, []);
  const { problems } = await checkFonts(pdf, pathsOf(courierNew));
  assert.ok(problems.includes("the PDF holds the font CinemintMono-Regular"));
});

test("a letter that the font does not have is found, and stops the export", async () => {
  const star = changeLines((text) => [text.replace("Mưa", "★ưa")]);
  const font = readFont(cinemintMono);
  assert.deepEqual(font.missingFrom(star), ["★"]);
  const { problems } = await checkFonts(
    draw(star, font),
    pathsOf(cinemintMono),
  );
  assert.notDeepEqual(problems, []);

  const [first] = elements;
  assert.ok(first);
  assert.throws(
    () =>
      exportPdf(
        [{ ...first, content: [{ text: "★" }] }],
        cinemintMono,
        "A4",
        12,
        name,
      ),
    /cannot draw: ★/,
  );
});

test("Typst does not take another font when the family is missing", () => {
  const font = { ...readFont(cinemintMono), family: "Cinemint Serif" };
  assert.throws(() => draw(layOut(), font), /unknown font family/);
  assert.ok(!existsSync(join(out, `${name}.pdf`)));
});

test("pages that differ between the fonts are found", async () => {
  const drawnIn = async (fontFiles: FontFiles, pages: Page[]) =>
    readPdf(draw(pages, readFont(fontFiles)));
  const courier = await drawnIn(courierNew, layOut());
  assert.deepEqual(comparePdfs(courier, await drawnIn(cinemintMono, layOut())), []);

  const moved = layOut().map((page) => ({
    ...page,
    lines: page.lines.map((line) => ({ ...line, row: line.row + 1 })),
  }));
  const wrong: Record<string, Page[]> = {
    // What happens without rounding: Courier New fits 34 characters, not 35.
    "another character width": layOut(0.601),
    "another letter": changeLines((text) => [text.replace("ướt", "ước")]),
    "lower lines": moved,
    "one more page": [...layOut(), ...layOut()],
  };
  for (const [what, pages] of Object.entries(wrong))
    assert.notDeepEqual(
      comparePdfs(courier, await drawnIn(cinemintMono, pages)),
      [],
      what,
    );
});

test("a font that forbids embedding stops the export", () => {
  const testFont: FontFiles = { ...cinemintMono, folder: temporary };
  for (const file of cinemintMono.files)
    copyFileSync(join(cinemintMono.folder, file), join(temporary, file));
  const run = (): string =>
    exportPdf(elements, testFont, "A4", 12, name).pdf;
  // The copy works as long as its permission is not changed.
  assert.ok(existsSync(run()));

  const path = join(temporary, "CinemintMono-Italic.ttf");
  const original = readFileSync(path);
  const forbid = (fsType: number): void => {
    const changed = Buffer.from(original);
    const tableCount = changed.readUInt16BE(4);
    for (let record = 12; record < 12 + tableCount * 16; record += 16)
      if (changed.toString("latin1", record, record + 4) === "OS/2")
        changed.writeUInt16BE(fsType, changed.readUInt32BE(record + 8) + 8);
    writeFileSync(path, changed);
  };
  // One of the four styles is enough.
  for (const [fsType, reason] of [
    [0x0002, /CinemintMono-Italic.ttf does not allow embedding: noEmbedding/],
    [0x0100, /noSubsetting/],
    [0x0200, /bitmapOnly/],
  ] as const) {
    // The PDF of an earlier export must be gone too.
    writeFileSync(path, original);
    assert.ok(existsSync(run()));
    forbid(fsType);
    assert.throws(run, reason);
    assert.ok(!existsSync(join(out, `${name}.pdf`)));
  }
  // A second file of the family that the export did not check.
  renameSync(path, join(temporary, "Second.ttf"));
  writeFileSync(path, original);
  assert.throws(run, /other files of Cinemint Mono.*second\.ttf/);
  assert.ok(!existsSync(join(out, `${name}.pdf`)));
  rmSync(join(temporary, "Second.ttf"));
  // Printing and editing are allowed here.
  for (const fsType of [0x0004, 0x0008]) {
    forbid(fsType);
    assert.ok(existsSync(run()));
  }
});
