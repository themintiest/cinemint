import assert from "node:assert/strict";
import { test } from "node:test";
import { toBlocks, type Block } from "./blocks.ts";
import {
  charactersPerLine,
  elementColumn,
  pageGeometry,
} from "./page-geometry.ts";
import { paginate } from "./paginate.ts";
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
