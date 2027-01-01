import assert from "node:assert/strict";
import { test } from "node:test";
import { toBlocks, type Block } from "./blocks.ts";
import {
  charactersPerLine,
  elementColumn,
  pageGeometry,
} from "./page-geometry.ts";
import { paginate } from "./paginate.ts";
import { toDrawing } from "./render.ts";
import { sampleScreenplay } from "./sample.ts";
import type { ElementType, ScreenplayElement } from "./screenplay.ts";
import { inches, toPoints } from "./units.ts";

const a4 = pageGeometry("A4", 12, 0.5996);
const element = (
  type: ElementType,
  text: string,
  id = "e",
): ScreenplayElement => ({
  id,
  type,
  content: [{ text }],
});
const drawn = (blocks: Block[]): string[] =>
  blocks
    .flatMap((b) => b.lines)
    .map((line) => line.spans.map((span) => span.text).join(""));

test("characters and lines match the table in spec 6.3", () => {
  const table = [
    ["Letter", 11, 65, 58],
    ["Letter", 12, 60, 54],
    ["Letter", 14, 51, 46],
    ["A4", 12, 57, 58],
  ] as const;
  for (const [paper, size, characters, lines] of table) {
    for (const width of [0.5996, 0.6, 0.6001]) {
      const page = pageGeometry(paper, size, width);
      assert.equal(
        charactersPerLine(elementColumn("action", page), page),
        characters,
      );
      assert.equal(page.linesPerPage, lines);
    }
  }
});

test("a line of exactly the limit stays whole and one more character wraps", () => {
  const limits = [
    ["action", 57],
    ["dialogue", 35],
    ["parenthetical", 23], // 25 with its parentheses
  ] as const;
  for (const [type, limit] of limits) {
    const text = "ế ".repeat(limit).slice(0, limit - 1) + "ế";
    assert.equal(drawn(toBlocks([element(type, text)], a4)).length, 1);
    assert.equal(drawn(toBlocks([element(type, `${text}ế`)], a4)).length, 2);
  }
});

test("decomposed Vietnamese counts and prints as composed", () => {
  const composed = "Tiếng Việt ".repeat(12).trim();
  const lines = drawn(toBlocks([element("action", composed)], a4));
  assert.deepEqual(
    drawn(toBlocks([element("action", composed.normalize("NFD"))], a4)),
    lines,
  );
  assert.equal(lines.join(" "), composed);
});

test("line ranges cover each element without gaps", () => {
  const elements = sampleScreenplay(20);
  const lines = toBlocks(elements, a4).flatMap((block) => block.lines);
  for (const { id, content } of elements) {
    const text = content
      .map((run) => run.text)
      .join("")
      .normalize("NFC");
    let position = 0;
    for (const line of lines.filter((l) => l.elementId === id)) {
      assert.equal(line.start, position);
      const shown = line.spans
        .map((span) => span.text)
        .join("")
        .toLowerCase();
      const source = text.slice(line.start, line.end).trimEnd().toLowerCase();
      assert.equal(
        shown.replace(/^\(|\)$/g, ""),
        source.replace(/^\(|\)$/g, ""),
      );
      position = line.end;
    }
    assert.equal(position, text.length);
  }
});

test("capitals longer than the typed letter keep the range of the typed text", () => {
  const [line] = toBlocks([element("shot", "Straße")], a4).flatMap(
    (block) => block.lines,
  );
  assert.equal(line?.spans[0]?.text, "STRASSE");
  assert.deepEqual([line.start, line.end], [0, 6]);
});

test("elements start where spec 6.3 puts them", () => {
  const starts = [
    ["sceneHeading", 1.5],
    ["action", 1.5],
    ["character", 3.7],
    ["parenthetical", 3.1],
    ["dialogue", 2.5],
    ["subheader", 1.5],
    ["special", 1.5],
    ["shot", 1.5],
  ] as const;
  for (const [type, inch] of starts) {
    assert.equal(
      toBlocks([element(type, "a")], a4)[0]?.lines[0]?.xUnits,
      inches(inch),
    );
  }
  const transition = toBlocks([element("transition", "Cut to:")], a4)[0]
    ?.lines[0];
  assert.equal(
    (transition?.xUnits ?? 0) + 7 * a4.characterWidthUnits,
    a4.rightEdgeUnits,
  );
  assert.equal(toPoints(a4.characterWidthUnits), 7.2);
});

test("blank lines at the top of a page are dropped", () => {
  const blocks = toBlocks(
    [element("action", "a", "1"), element("action", "b", "2")],
    a4,
  );
  assert.deepEqual(
    paginate(blocks, 2).map((page) => page.lines.map((l) => l.row)),
    [[0], [0]],
  );
  assert.deepEqual(
    paginate(blocks, 3).map((page) => page.lines.map((l) => l.row)),
    [[0, 2]],
  );
});

test("a page keeps the number it is given", () => {
  const blocks = toBlocks(sampleScreenplay(6), a4).slice(3);
  const pages = paginate(blocks, a4.linesPerPage, (index) => ({
    number: index === 0 ? "21" : `21${String.fromCharCode(64 + index)}`,
    showNumber: true,
  }));
  assert.equal(pages[1]?.number, "21A");
  assert.equal(pages[0]?.lines[0]?.elementId, blocks[0]?.lines[0]?.elementId);
});

test("a block may have two columns", () => {
  const [left] = toBlocks([element("action", "one\ntwo", "left")], a4);
  const [right] = toBlocks([element("action", "three\nfour", "right")], a4);
  assert.ok(left && right);
  const dual: Block = { ...left, lines: [...left.lines, ...right.lines] };
  const [page] = paginate([dual], a4.linesPerPage);
  assert.deepEqual(
    page?.lines.map((line) => line.row),
    [0, 0, 1, 1],
  );
});

const linesOf = (type: ElementType, text: string): string[] =>
  drawn(toBlocks([element(type, text)], a4));

test("a line breaks at a space and never after a hyphen", () => {
  const start = "a".repeat(30);
  assert.deepEqual(linesOf("dialogue", `${start} bbb-ccc`), [start, "bbb-ccc"]);
  assert.deepEqual(linesOf("dialogue", `${start} b–c—d-e`), [start, "b–c—d-e"]);
});

test("a word longer than the line starts on a new line and loses nothing", () => {
  const text = `Lan ${"ế".repeat(80)} đi`;
  const expected = [
    "Lan",
    "ế".repeat(35),
    "ế".repeat(35),
    `${"ế".repeat(10)} đi`,
  ];
  assert.deepEqual(linesOf("dialogue", text), expected);
  assert.deepEqual(linesOf("dialogue", text.normalize("NFD")), expected);
});

test("a letter without a composed form keeps its accents when a word is cut", () => {
  const letter = "x\u0323\u0301";
  assert.deepEqual(linesOf("dialogue", letter.repeat(36)), [
    letter.repeat(35),
    letter,
  ]);
});

test("later lines of a Parenthetical start under its text and hold 24", () => {
  const text = "a".repeat(24 + 24 + 23);
  const blocks = toBlocks([element("parenthetical", text)], a4);
  const later = inches(3.1) + a4.characterWidthUnits;
  assert.deepEqual(
    blocks[0]?.lines.map((line) => [line.xUnits, line.characterCount]),
    [
      [inches(3.1), 25],
      [later, 24],
      [later, 24],
    ],
  );
  assert.deepEqual(drawn(blocks), [
    `(${"a".repeat(24)}`,
    "a".repeat(24),
    `${"a".repeat(23)})`,
  ]);
});

test("the period of the page number ends at the right margin, half an inch down", () => {
  const pages = paginate(toBlocks(sampleScreenplay(20), a4), a4.linesPerPage);
  const drawing = toDrawing(pages, a4, "Cinemint Mono");
  for (const index of [1, 9]) {
    const number = drawing.pages[index]?.[0];
    assert.ok(number);
    const text = number.spans[0]?.text ?? "";
    assert.equal(text, `${index + 1}.`);
    const end = number.xPt + text.length * 7.2;
    assert.ok(Math.abs(end - toPoints(a4.rightEdgeUnits)) < 1e-6);
    assert.ok(Math.abs(number.baselinePt - (36 + 0.8 * 12)) < 1e-6);
  }
  assert.ok(!drawing.pages[0]?.some((text) => text.spans[0]?.text === "1."));
});

test("a blank line inside an element stays at the top of a page", () => {
  const pages = paginate(toBlocks([element("action", "a\nb\n\nc")], a4), 2);
  assert.deepEqual(
    pages.map((page) => page.lines.map((line) => line.characterCount)),
    [
      [1, 1],
      [0, 1],
    ],
  );
});

test("empty elements print as empty lines", () => {
  assert.deepEqual(linesOf("action", ""), [""]);
  assert.deepEqual(linesOf("parenthetical", ""), [""]);
  const elements = ["a", "", "b"].map((text, index) =>
    element("action", text, String(index)),
  );
  const [page] = paginate(toBlocks(elements, a4), a4.linesPerPage);
  assert.deepEqual(
    page?.lines.map((line) => line.row),
    [0, 2, 4],
  );
});

type Draft = [type: ElementType, text: string];
const blocksOf = (...drafts: Draft[]): Block[] =>
  toBlocks(
    drafts.map(([type, text], index) => element(type, text, String(index))),
    a4,
  );

test("empty elements at the end do not create a page", () => {
  const pageCount = (...drafts: Draft[]): number =>
    paginate(blocksOf(...drafts), 1).length;
  for (const blank of ["", "   ", "\n\n", " \n "]) {
    const empty: Draft[] = [
      ["action", blank],
      ["character", blank],
      ["parenthetical", blank],
      ["dialogue", blank],
      ["sceneHeading", blank],
    ];
    assert.equal(pageCount(["action", "a"], ...empty), 1);
    assert.equal(pageCount(["character", "Lan"], ["dialogue", blank]), 1);
  }
  assert.equal(pageCount(["action", "a"], ["action", ""], ["action", "b"]), 3);
  assert.equal(pageCount(["action", ""]), 1);
  // Line breaks after text belong to an element that is not empty.
  assert.equal(pageCount(["action", "a\n"]), 2);
});

test("an element with only spaces or line breaks keeps its height before other text", () => {
  const [page] = paginate(
    blocksOf(["action", "a"], ["action", " \n\n "], ["action", "b"]),
    58,
  );
  assert.deepEqual(
    page?.lines.map((line) => line.row),
    [0, 2, 3, 4, 6],
  );
});

test("a Parenthetical without visible text prints one blank line and keeps its text", () => {
  for (const blank of ["", " ", "\n", " \n "]) {
    const lines = blocksOf(["parenthetical", blank]).flatMap(
      (block) => block.lines,
    );
    assert.deepEqual(
      lines.map(({ characterCount, start, end }) => [
        characterCount,
        start,
        end,
      ]),
      [[0, 0, blank.length]],
    );
  }
});

test("an empty Scene Heading keeps its number", () => {
  const blocks = blocksOf(
    ["sceneHeading", "a"],
    ["sceneHeading", " "],
    ["sceneHeading", "b"],
  );
  assert.deepEqual(
    blocks.map((block) => block.marginTexts.map((text) => text.spans[0]?.text)),
    [
      ["1", "1"],
      ["2", "2"],
      ["3", "3"],
    ],
  );
});
