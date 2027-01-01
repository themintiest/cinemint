// Shows that the checking script fails on a wrong layout, at least once for each rule.
// Each case is exported to a PDF twice: laid out correctly, which must pass, and wrongly.
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { after, test } from "node:test";
import { toBlocks, type Block } from "../src/blocks.ts";
import { cinemintMono, readFont } from "../src/font.ts";
import { pageGeometry, type PageGeometry } from "../src/page-geometry.ts";
import {
  findPageRanges,
  paginate,
  placePages,
  toRows,
  type Page,
} from "../src/paginate.ts";
import { renderPdf, toLayout } from "../src/render.ts";
import type { ElementType, Mark, ScreenplayElement } from "../src/screenplay.ts";
import {
  checkPages,
  checkStored,
  checkTable,
  type Report,
  type Rule,
} from "./check-pages.ts";
import { readPdf } from "./read-pdf.ts";

type Draft = [type: ElementType, text: string, manual?: "new page"];
const toElements = (drafts: Draft[]): ScreenplayElement[] =>
  drafts.map(([type, text, manual], index) => ({
    id: String(index),
    type,
    content: [{ text }],
    ...(manual ? { pageBreakBefore: true } : {}),
  }));

const font = readFont(cinemintMono);
const a4 = pageGeometry("A4", 12, font.characterWidthEm);
const capacity = a4.linesPerPage;
const characterUnits = a4.characterWidthUnits;

const pdfName = `wrong-layout-${process.pid}`;
const files: string[] = [];
after(() => files.forEach((file) => rmSync(file, { force: true })));

async function check(
  drafts: Draft[],
  pages: Page[],
  geometry = a4,
  layoutPages = pages,
): Promise<Report> {
  const pdf = renderPdf(pages, geometry, font, pdfName);
  files.push(
    ...["pdf", "json", "layout.json"].map((end) => pdf.replace(/pdf$/, end)),
  );
  const report = checkPages(
    toElements(drafts),
    await readPdf(pdf),
    toLayout(layoutPages),
    "A4",
    12,
  );
  checkTable(report, "A4", 12);
  return report;
}

// Small layouts do not reach the limits of the table, so only its own case checks them.
const problemsOf = ({ problems }: Report): Rule[] =>
  problems.filter(({ page }) => page > 0).map(({ rule }) => rule);

interface Wrong {
  blocks: Block[];
  /** The correct pages, to change. */
  pages: Page[];
  /** Pages that end before the given rows, whatever the rules say. */
  endingAt: (...ends: number[]) => Page[];
}

function fails(
  rule: Rule,
  name: string,
  drafts: Draft[],
  wrong: (layout: Wrong) => Page[],
  geometry: PageGeometry = a4,
): void {
  test(`${rule}: ${name}`, async () => {
    const layOut = (): Page[] =>
      paginate(toBlocks(toElements(drafts), a4), capacity);
    assert.deepEqual(problemsOf(await check(drafts, layOut())), []);

    const blocks = toBlocks(toElements(drafts), a4);
    const endingAt = (...ends: number[]): Page[] =>
      placePages(
        blocks,
        [...ends, toRows(blocks).length].map((end, index) => ({
          start: ends[index - 1] ?? 0,
          end,
          breaksRules: true,
        })),
      );
    const pages = wrong({ blocks, pages: layOut(), endingAt });
    const found = problemsOf(await check(drafts, pages, geometry));
    assert.ok(found.includes(rule), `found only: ${found.join(", ")}`);
  });
}

/** The layout is correct here, but the PDF does not show it. */
function failsInPdf(
  rule: Rule,
  name: string,
  drafts: Draft[],
  change: (pages: Page[]) => Page[],
): void {
  test(`${rule}: ${name}, only in the PDF`, async () => {
    const pages = paginate(toBlocks(toElements(drafts), a4), capacity);
    const found = problemsOf(await check(drafts, change(pages), a4, pages));
    assert.ok(found.includes(rule), `found only: ${found.join(", ")}`);
  });
}

/** An Action of exactly this many lines. */
const linesOfText = (count: number, word = "Mưa"): string =>
  Array.from({ length: count }, (_, index) => `${word} ${index + 1}.`).join(
    "\n",
  );
const fill = (count: number): Draft => ["action", linesOfText(count)];
const body = (page: Page | undefined): Page["lines"] => page?.lines ?? [];

/** The speech uses the whole page, and a manual page break cuts it there. */
const fullPageSpeech: Draft[] = [
  ["character", "Lan (V.O.)"],
  ["dialogue", linesOfText(57)],
  ["dialogue", "Dạ.", "new page"],
];
const breakAfterName: Draft[] = [
  ["character", "Lan"],
  ["dialogue", linesOfText(3), "new page"],
];
const montage: Draft[] = [
  fill(3),
  ...Array.from({ length: 70 }, (_, index): Draft => [
    (["shot", "subheader", "special"] as const)[index % 3] ?? "shot",
    `Cảnh ${index + 1}`,
  ]),
  fill(3),
];

const unusual: [string, Draft[]][] = [
  ["a manual page break in a speech on a full page", fullPageSpeech],
  ["a manual page break right after the name", breakAfterName],
  ["a montage longer than a page", montage],
  [
    "line breaks after the last text that reach a new page",
    [fill(50), ["action", `a${"\n".repeat(20)}`]],
  ],
  [
    "a last speech whose line breaks reach a new page",
    [fill(50), ["character", "Lan"], ["dialogue", `a${"\n".repeat(20)}`]],
  ],
  [
    "line breaks after the last text, then empty elements",
    [fill(50), ["action", `a${"\n".repeat(20)}`], ["action", ""]],
  ],
  [
    "a screenplay without text",
    [
      ["sceneHeading", ""],
      ["action", ""],
    ],
  ],
  [
    "spaces that do not break, at the ends of a line",
    [["action", "\u00a0Mưa.\u00a0"], ["action", `${"a".repeat(56)}\u00a0 b`]],
  ],
  [
    "a name with a space that does not break",
    [fill(40), ["character", "Bà\u00a0Hường"], ["dialogue", linesOfText(30)]],
  ],
  [
    "a ligature and a soft hyphen in pasted text",
    [
      ["action", "Anh mở ﬁle cũ."],
      ["action", "Cánh cửa khép\u00ad lại, kẽo\u00adkẹt."],
      ["action", "\u00adMưa.\u00ad"],
    ],
  ],
  [
    "text centered with spaces",
    [
      ["action", `${" ".repeat(50)}HẾT`],
      ["dialogue", `${" ".repeat(24)}Hết`],
    ],
  ],
  [
    "capitals that are longer than the typed letter",
    [["sceneHeading", `Straße ${"ß".repeat(60)} x`], fill(2)],
  ],
  [
    "a blank page between manual page breaks",
    [
      ["action", "a"],
      ["action", "", "new page"],
      ["action", "b", "new page"],
      ["sceneHeading", "Int. Nhà"],
      fill(80),
    ],
  ],
  [
    "a page full of line breaks",
    [["action", `a${"\n".repeat(150)}b`], fill(60)],
  ],
  [
    "a blank page in a speech between manual page breaks",
    [
      ["character", "Lan"],
      ["dialogue", "a"],
      ["dialogue", "", "new page"],
      ["dialogue", "b", "new page"],
      fill(80),
    ],
  ],
  [
    "a page full of line breaks in a speech",
    [["character", "Lan"], ["dialogue", `a${"\n".repeat(150)}b`], fill(60)],
  ],
  [
    "spaces at the start of a line",
    [
      ["action", "  Mưa."],
      ["character", "Lan"],
      ["dialogue", "Dạ.\n  Vâng."],
      ["transition", " Cắt sang:"],
    ],
  ],
];
for (const [name, drafts] of unusual)
  test(`passes: ${name}`, async () => {
    const blocks = toBlocks(toElements(drafts), a4);
    const report = await check(drafts, paginate(blocks, capacity));
    assert.deepEqual(problemsOf(report), []);
  });

// ---- Page breaks ----

fails(
  "Scene Heading ends a page",
  "before an Action",
  [fill(56), ["sceneHeading", "Int. Nhà - Đêm"], fill(3)],
  ({ endingAt }) => endingAt(57),
);
fails(
  "Scene Heading ends a page",
  "between its two lines",
  [fill(56), ["sceneHeading", `Int. ${"Nhà ".repeat(18)}- Đêm`], fill(3)],
  ({ endingAt }) => endingAt(57),
);
for (const type of ["subheader", "special", "shot"] as const) {
  fails(
    "Subheader, Special or Shot ends a page",
    type,
    [fill(56), [type, "Cận cảnh"], fill(3)],
    ({ endingAt }) => endingAt(57),
  );
}
fails(
  "Scene Heading ends a page",
  "before a Shot",
  [fill(56), ["sceneHeading", "Int. Nhà"], ["shot", "Cận cảnh"], fill(3)],
  ({ endingAt }) => endingAt(57),
);
fails(
  "Subheader, Special or Shot ends a page",
  "between the two lines of a Shot",
  [fill(56), ["shot", `Cận cảnh ${"tay ".repeat(20)}`], ["shot", "b"], fill(3)],
  ({ endingAt }) => endingAt(57),
);
fails(
  "Subheader, Special or Shot ends a page",
  "the last one of a row",
  [fill(54), ["shot", "a"], ["special", "b"], fill(3)],
  ({ endingAt }) => endingAt(56),
);
fails(
  "page ends too early",
  "Shots in a row are kept together",
  [fill(40), ["shot", "a"], ["special", "b"], ["subheader", "c"], fill(40)],
  ({ endingAt }) => endingAt(40),
);
const speech = (lines: number, name = "Lan (V.O.)"): Draft[] => [
  ["character", name],
  ["dialogue", linesOfText(lines)],
];
fails(
  "Character ends a page",
  "before its Dialogue",
  [fill(54), ...speech(5)],
  ({ endingAt }) => endingAt(55),
);
fails(
  "two lines after the name",
  "only one line",
  [fill(53), ...speech(6)],
  ({ endingAt }) => endingAt(55),
);
fails(
  "two lines after the name",
  "only one line under the repeated name",
  [...speech(80)],
  ({ endingAt }) => endingAt(57, 58),
);
fails(
  "Parenthetical ends a page",
  "between two parts of a speech",
  [
    fill(50),
    ...speech(3),
    ["parenthetical", "khẽ"],
    ["dialogue", linesOfText(5)],
  ],
  ({ endingAt }) => endingAt(55),
);
fails(
  "Parenthetical ends a page",
  "at the end of a speech",
  [fill(51), ...speech(4), ["parenthetical", "khẽ"], fill(5)],
  ({ endingAt }) => endingAt(57),
);
fails(
  "Transition starts a page",
  "after an Action",
  [fill(57), ["transition", "Cắt sang:"], fill(3)],
  ({ endingAt }) => endingAt(57),
);
for (const [name, end] of [
  ["one line before", 51],
  ["one line after", 55],
] as const) {
  fails(
    "two lines of Action",
    name,
    [fill(50), fill(6), fill(9)],
    ({ endingAt }) => endingAt(end),
  );
}
fails(
  "two lines of speech on the new page",
  "only one",
  [fill(50), ...speech(6)],
  ({ endingAt }) => endingAt(56),
);
fails(
  "page ends too early",
  "an Action is moved although it could be cut",
  [fill(50), fill(20)],
  ({ endingAt }) => endingAt(50),
);
fails(
  "page ends too early",
  "a speech is cut only after a sentence",
  [
    fill(50),
    ["character", "Lan"],
    ["dialogue", `${"Mưa rơi mãi ".repeat(5)}thôi. ${"Gió ".repeat(60)}`],
  ],
  ({ endingAt }) => endingAt(53),
);
fails(
  "page ends too early",
  "a page is broken between two headings that fit",
  [fill(40), ["sceneHeading", "A"], ["sceneHeading", "B"], fill(20)],
  ({ endingAt }) => endingAt(41),
);

// ---- Generated text ----

const cutSpeech = [fill(40), ...speech(30)];
const isMore = ({ spans }: { spans: { text: string }[] }): boolean =>
  spans[0]?.text === "(MORE)";
const isRepeatedName = ({ spans }: { spans: { text: string }[] }): boolean =>
  /\(CONT'D\)/.test(spans[0]?.text ?? "");
const changeMargin = (
  pages: Page[],
  change: (text: Page["marginTexts"][number]) => Page["marginTexts"],
): Page[] =>
  pages.map((page) => ({
    ...page,
    marginTexts: page.marginTexts.flatMap(change),
  }));

fails("(MORE)", "missing", cutSpeech, ({ pages }) =>
  changeMargin(pages, (text) => (isMore(text) ? [] : [text])),
);
fails("(MORE)", "at the Dialogue position", cutSpeech, ({ pages }) =>
  changeMargin(pages, (text) =>
    isMore(text)
      ? [{ ...text, xUnits: body(pages[1])[0]?.xUnits ?? 0 }]
      : [text],
  ),
);
fails(
  "(MORE)",
  "one line too low",
  [fill(40), ...speech(30), fill(1)],
  ({ endingAt }) =>
    changeMargin(endingAt(54), (text) =>
      isMore(text) ? [{ ...text, row: text.row + 1 }] : [text],
    ),
);
fails("lines per page", "(MORE) has no room", cutSpeech, ({ endingAt }) =>
  endingAt(57),
);
fails("repeated name", "missing", cutSpeech, ({ pages }) =>
  changeMargin(pages, (text) => (isRepeatedName(text) ? [] : [text])),
);
fails(
  "extension and (CONT'D)",
  "the extension is lost",
  cutSpeech,
  ({ pages }) =>
    changeMargin(pages, (text) =>
      isRepeatedName(text)
        ? [{ ...text, spans: [{ text: "LAN (CONT'D)", marks: [] }] }]
        : [text],
    ),
);
fails(
  "extension and (CONT'D)",
  "(CONT'D) is added twice",
  [fill(40), ...speech(30, "Lan (cont'd)")],
  ({ pages }) =>
    changeMargin(pages, (text) =>
      isRepeatedName(text)
        ? [
            {
              ...text,
              characterCount: 21,
              spans: [{ text: "LAN (CONT'D) (CONT'D)", marks: [] }],
            },
          ]
        : [text],
    ),
);
const addText = (
  pages: Page[],
  on: number,
  row: number,
  text: string,
): Page[] =>
  pages.map((page, index) =>
    index === on
      ? {
          ...page,
          lines: page.lines.map((line) =>
            row === 0 ? { ...line, row: line.row + 1 } : line,
          ),
          marginTexts: [
            ...page.marginTexts,
            {
              row,
              xUnits: toBlocks(toElements([["character", "a"]]), a4)[0]
                ?.lines[0]?.xUnits as number,
              characterCount: text.length,
              spans: [{ text, marks: [] }],
            },
          ],
        }
      : page,
  );
fails("(MORE)", "right after the name", breakAfterName, ({ pages }) =>
  addText(pages, 0, 1, "(MORE)"),
);
fails(
  "repeated name",
  "after a manual page break right after the name",
  breakAfterName,
  ({ pages }) => addText(pages, 1, 0, "LAN (CONT'D)"),
);
fails(
  "(MORE)",
  "below a full page before a manual page break",
  fullPageSpeech,
  ({ pages }) => addText(pages, 0, capacity, "(MORE)"),
);
fails(
  "page ends too early",
  "a short page makes room for (MORE) before a manual page break",
  fullPageSpeech,
  ({ endingAt }) => endingAt(56, 58),
);
fails(
  "repeated name",
  "left out with (MORE) on a full page",
  fullPageSpeech,
  ({ pages }) =>
    changeMargin(pages, (text) => (isRepeatedName(text) ? [] : [text])),
);
test("generated text is never stored: (MORE) or a changed screenplay", () => {
  const stored = JSON.stringify(toElements(cutSpeech));
  assert.equal(checkStored(stored, stored).length, 0);
  const withMore = JSON.stringify(
    toElements([...cutSpeech, ["dialogue", "(MORE)"]]),
  );
  assert.equal(checkStored(withMore, withMore).length, 1);
  const renamed = stored.replace("(V.O.)", "(V.O.) (CONT'D)");
  assert.equal(checkStored(stored, renamed).length, 1);
});

// ---- Manual page breaks ----

fails(
  "manual page break",
  "ignored",
  [fill(5), ["action", "Mưa.", "new page"]],
  ({ endingAt }) => endingAt(),
);
fails(
  "manual page break",
  "moved before the Scene Heading above it",
  [fill(5), ["sceneHeading", "Int. Nhà"], ["action", "Mưa.", "new page"]],
  ({ endingAt }) => endingAt(5),
);

const manualBreak: Draft[] = [fill(5), ["action", "Mưa.", "new page"]];
const blankPage: Page = {
  number: "2",
  showNumber: true,
  lines: [],
  marginTexts: [],
};
const withBlankPage = ([first, second]: Page[]): Page[] => [
  first as Page,
  blankPage,
  { ...(second as Page), number: "3" },
];
fails(
  "page ends too early",
  "an extra blank page before a manual page break",
  manualBreak,
  ({ pages }) => withBlankPage(pages),
);

// ---- Lines, positions and style ----

const longText: Draft[] = [
  ["action", `${"dài ".repeat(40)}${"ế".repeat(140)}`],
  ["character", "Lan"],
  ["dialogue", "Mưa rơi ướt cả hiên nhà ngày xưa. ".repeat(4)],
];
for (const difference of [-1, 1]) {
  fails(
    "line breaks and text",
    `${difference} character in an Action line`,
    longText,
    () =>
      paginate(
        toBlocks(toElements(longText), {
          ...a4,
          rightEdgeUnits: a4.rightEdgeUnits + difference * characterUnits,
        }),
        capacity,
      ),
  );
}
/** Lays out other text than the screenplay holds. */
const instead = (drafts: Draft[]) => (): Page[] =>
  paginate(toBlocks(toElements(drafts), a4), capacity);
const thirty = "a".repeat(30);
fails(
  "line breaks and text",
  "a break after a hyphen",
  [["dialogue", `${thirty} bbb-ccc`]],
  instead([["dialogue", `${thirty} bbb-\nccc`]]),
);
fails(
  "line breaks and text",
  "a long word fills up the line before it",
  [["action", `Lan ${"ế".repeat(80)}`]],
  instead([["action", `Lan ${"ế".repeat(53)}\n${"ế".repeat(27)}`]]),
);
fails(
  "line breaks and text",
  "letters are counted in NFD",
  [["action", "Tiếng Việt ".repeat(12)]],
  () => {
    const wide = Math.floor(
      (57 * "Tiếng Việt ".length) / "Tiếng Việt ".normalize("NFD").length,
    );
    const rightEdgeUnits = a4.rightEdgeUnits - (57 - wide) * characterUnits;
    return paginate(
      toBlocks(toElements([["action", "Tiếng Việt ".repeat(12)]]), {
        ...a4,
        rightEdgeUnits,
      }),
      capacity,
    );
  },
);
fails(
  "line breaks and text",
  "a hint prints",
  [
    ["action", "a"],
    ["dialogue", ""],
    ["action", "b"],
  ],
  instead([
    ["action", "a"],
    ["dialogue", "Lời thoại"],
    ["action", "b"],
  ]),
);
fails(
  "line breaks and text",
  "an empty Parenthetical prints ()",
  [
    ["character", "Lan"],
    ["parenthetical", ""],
    ["dialogue", "Dạ."],
  ],
  ({ pages }) =>
    pages.map((page) => ({
      ...page,
      lines: page.lines.map((line) =>
        line.characterCount === 0
          ? { ...line, characterCount: 2, spans: [{ text: "()", marks: [] }] }
          : line,
      ),
    })),
);
fails(
  "line breaks and text",
  "the last line is lost",
  [fill(70)],
  ({ pages }) =>
    pages.map((page) => ({ ...page, lines: page.lines.slice(0, -1) })),
);

test("characters per line and lines per page: one less than in the table", async () => {
  const drafts: Draft[] = [["action", "ế".repeat(57 * 100)]];
  const rules = async (
    geometry: PageGeometry,
    lines: number,
  ): Promise<Rule[]> =>
    (
      await check(
        drafts,
        paginate(toBlocks(toElements(drafts), geometry), lines),
      )
    ).problems.map(({ rule }) => rule);
  assert.deepEqual(await rules(a4, capacity), []);
  const fewerLines = await rules(a4, capacity - 1);
  assert.ok(fewerLines.includes("lines per page"));
  const narrow = { ...a4, rightEdgeUnits: a4.rightEdgeUnits - characterUnits };
  const fewerCharacters = await rules(narrow, capacity);
  assert.ok(fewerCharacters.includes("characters per line"));
});
fails("lines per page", "one line too many", [fill(80)], ({ endingAt }) =>
  endingAt(59),
);

fails("baseline", "0.7 of the font size", [fill(3)], ({ pages }) => pages, {
  ...a4,
  baselineInLineUnits: (a4.lineHeightUnits * 7) / 10,
});
fails(
  "paper and fonts",
  "Letter instead of A4",
  [fill(3)],
  ({ pages }) => pages,
  {
    ...a4,
    widthUnits: pageGeometry("Letter", 12, 0.6).widthUnits,
  },
);

const everyType: Draft[] = [
  ["sceneHeading", "Int. Nhà"],
  ["action", "Mưa."],
  ["character", "Lan"],
  ["parenthetical", "quay mặt đi, tay giữ chiếc túi"],
  ["dialogue", "Dạ."],
  ["subheader", "Bếp"],
  ["special", "Hồi tưởng"],
  ["shot", "Cận cảnh"],
  ["transition", "Cắt sang:"],
];
everyType.forEach(([type], index) =>
  fails("element positions", type, everyType, ({ pages }) =>
    pages.map((page) => ({
      ...page,
      lines: page.lines.map((line) =>
        line.elementId === String(index)
          ? { ...line, xUnits: line.xUnits + characterUnits }
          : line,
      ),
    })),
  ),
);
fails(
  "element positions",
  "later lines of a Parenthetical start under (",
  everyType,
  ({ pages }) =>
    pages.map((page) => ({
      ...page,
      lines: page.lines.map((line) =>
        line.elementId === "3" && line.start > 0
          ? { ...line, xUnits: line.xUnits - characterUnits }
          : line,
      ),
    })),
);
for (const index of [0, 5]) {
  fails(
    "element style",
    `${everyType[index]?.[0]} is not bold`,
    everyType,
    ({ pages }) =>
      pages.map((page) => ({
        ...page,
        lines: page.lines.map((line) =>
          line.elementId === String(index)
            ? {
                ...line,
                spans: line.spans.map(({ text }) => ({ text, marks: [] })),
              }
            : line,
        ),
      })),
  );
}

const styled: ScreenplayElement[] = [
  {
    id: "0",
    type: "action",
    content: [
      { text: "Anh " },
      { text: "không", marks: ["italic"] },
      { text: " đi. " },
      { text: "Mưa rơi mãi ".repeat(8), marks: ["bold"] },
      { text: "to", marks: ["bold", "italic"] },
    ],
  },
  { id: "1", type: "character", content: [{ text: "Lan", marks: ["bold"] }] },
  {
    id: "2",
    type: "parenthetical",
    content: [{ text: "khẽ", marks: ["italic"] }],
  },
  { id: "3", type: "dialogue", content: [{ text: linesOfText(80) }] },
];
const styles: [string, string[], (text: string) => Mark[]][] = [
  ["a lost italic", ["không"], () => []],
  ["a bold Dialogue", ["Mưa 3."], () => ["bold"]],
  ["a bold name", ["LAN"], () => ["bold"]],
  ["a bold (MORE)", ["(MORE)"], () => ["bold"]],
  ["an italic repeated name", ["LAN (CONT'D)"], () => ["italic"]],
  ["an italic parenthesis", ["("], () => ["italic"]],
];
test("element style: bold and italic inside a line", async () => {
  const pages = paginate(toBlocks(styled, a4), capacity);
  const run = async (wrong: Page[]): Promise<Rule[]> => {
    const pdf = renderPdf(wrong, a4, font, pdfName);
    return problemsOf(
      checkPages(styled, await readPdf(pdf), toLayout(wrong), "A4", 12),
    );
  };
  assert.deepEqual(await run(pages), []);
  for (const [name, texts, marks] of styles) {
    const change = <T extends Page["marginTexts"][number]>(text: T): T => ({
      ...text,
      spans: text.spans.map((span) =>
        texts.includes(span.text) ? { ...span, marks: marks(span.text) } : span,
      ),
    });
    const wrong = pages.map((page) => ({
      ...page,
      lines: page.lines.map(change),
      marginTexts: page.marginTexts.map(change),
    }));
    assert.notDeepEqual(wrong, pages, name);
    assert.ok((await run(wrong)).includes("element style"), name);
  }
});

// ---- Blank lines and empty elements ----

for (const blankRowsBefore of [0, 2]) {
  fails(
    "blank lines",
    `${blankRowsBefore} before an Action`,
    [fill(2), fill(2)],
    ({ blocks }) =>
      paginate(
        blocks.map((block) => ({ ...block, blankRowsBefore })),
        capacity,
      ),
  );
}
fails(
  "blank lines",
  "the spacing stays at the top of a page",
  [fill(57), fill(2)],
  ({ pages }) =>
    pages.map((page, index) => ({
      ...page,
      lines: body(page).map((line) => ({ ...line, row: line.row + index })),
    })),
);
fails(
  "blank lines",
  "a blank line inside an element is dropped at the top of a page",
  [["action", `${linesOfText(58)}\n\n${linesOfText(5)}`]],
  ({ pages }) =>
    pages.map((page, index) => ({
      ...page,
      lines: body(page)
        .slice(index)
        .map((line) => ({ ...line, row: line.row - index })),
    })),
);
fails(
  "blank lines",
  "an empty element takes no space",
  [fill(2), ["action", ""], fill(2)],
  ({ blocks }) =>
    paginate(
      blocks.filter((_, index) => index !== 1),
      capacity,
    ),
);
fails(
  "blank lines",
  "a blank line is written down on the wrong line",
  [["action", "a\n\nb"]],
  ({ pages }) =>
    pages.map((page) => ({
      ...page,
      lines: body(page).map((line) =>
        line.characterCount === 0 ? { ...line, row: 0 } : line,
      ),
    })),
);
fails(
  "line breaks and text",
  "line breaks after the last text are lost",
  [fill(50), ["action", `a${"\n".repeat(20)}`]],
  ({ pages }) => pages.slice(0, 1),
);
fails(
  "empty elements at the end",
  "one that fits is lost",
  [fill(5), ["action", ""]],
  ({ pages }) =>
    pages.map((page) => ({ ...page, lines: body(page).slice(0, -1) })),
);

// ---- The PDF does not show what the layout says ----

failsInPdf(
  "line breaks and text",
  "an extra blank page",
  manualBreak,
  withBlankPage,
);
failsInPdf(
  "line breaks and text",
  "an extra blank page at the end",
  manualBreak,
  (pages) => [...pages, { ...blankPage, number: "3" }],
);
failsInPdf(
  "line breaks and text",
  "the last page is missing",
  manualBreak,
  (pages) => pages.slice(0, 1),
);
failsInPdf("line breaks and text", "a lost line", [fill(5)], (pages) =>
  pages.map((page) => ({ ...page, lines: page.lines.slice(0, -1) })),
);
failsInPdf("blank lines", "a moved line", [fill(5)], (pages) =>
  pages.map((page) => ({
    ...page,
    lines: page.lines.map((line) =>
      line.row === 4 ? { ...line, row: 5 } : line,
    ),
  })),
);
failsInPdf("line breaks and text", "a line drawn twice", [fill(5)], (pages) =>
  pages.map((page) => ({
    ...page,
    lines: [...page.lines, ...page.lines.slice(-1)],
  })),
);
fails(
  "empty elements at the end",
  "an extra page",
  [fill(58), ["action", ""], ["action", " "]],
  ({ endingAt }) => endingAt(58),
);

// ---- Scene numbers and page numbers ----

const scenes: Draft[] = [
  ["sceneHeading", `Int. ${"Nhà ".repeat(18)}- Đêm`],
  fill(2),
  ["sceneHeading", ""],
  fill(2),
  ["sceneHeading", ""],
];
type MarginText = Page["marginTexts"][number];
const wrongNumbers: [string, (text: MarginText) => MarginText[]][] = [
  [
    "missing",
    ({ xUnits, ...text }) => (xUnits > 5e7 ? [] : [{ xUnits, ...text }]),
  ],
  ["moved", (text) => [{ ...text, xUnits: text.xUnits + characterUnits }]],
  ["on the second line", (text) => [{ ...text, row: text.row + 1 }]],
  [
    "starting from 2",
    (text) => [
      {
        ...text,
        spans: [
          { text: `${Number(text.spans[0]?.text) + 1}`, marks: ["bold"] },
        ],
      },
    ],
  ],
  [
    "not bold",
    (text) => [
      { ...text, spans: text.spans.map((span) => ({ ...span, marks: [] })) },
    ],
  ],
];
wrongNumbers.push(["drawn twice", (text) => [text, text]]);
for (const [name, change] of wrongNumbers)
  fails("scene numbers", name, scenes, ({ pages }) =>
    changeMargin(pages, change),
  );

const threePages = [fill(150)];
const numbered =
  (number: (index: number) => string, from = 1) =>
  ({ blocks }: Wrong): Page[] =>
    placePages(blocks, findPageRanges(blocks, capacity), (index) => ({
      number: number(index),
      showNumber: index >= from,
    }));
fails(
  "scene numbers",
  "missing on an empty Scene Heading at the end",
  scenes,
  ({ pages }) =>
    changeMargin(pages, (text) => (text.spans[0]?.text === "3" ? [] : [text])),
);

fails(
  "page numbers",
  "shown on page 1",
  threePages,
  numbered((index) => `${index + 1}`, 0),
);
fails(
  "page numbers",
  "the title page is counted",
  threePages,
  numbered((index) => `${index + 2}`),
);
fails(
  "page numbers",
  "missing",
  threePages,
  numbered(() => "", 9),
);
fails(
  "page numbers",
  "not at the right margin",
  threePages,
  ({ pages }) => pages,
  { ...a4, rightEdgeUnits: a4.rightEdgeUnits + characterUnits },
);
