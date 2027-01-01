// Special cases of spec 6.3, and cases where no page end keeps the rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toBlocks } from "./blocks.ts";
import { pageGeometry } from "./page-geometry.ts";
import { findPageRanges, placePages } from "./paginate.ts";
import type { ElementType, ScreenplayElement } from "./screenplay.ts";

type Draft = [type: ElementType, text: string, manual?: "new page"];
const a4 = pageGeometry("A4", 12, 0.6);

/** The texts of each page, and the pages where no break keeps the rules. */
function layOut(...drafts: Draft[]): { pages: string[][]; broken: number[] } {
  const elements = drafts.map(
    ([type, text, manual], index): ScreenplayElement => ({
      id: String(index),
      type,
      content: [{ text }],
      ...(manual ? { pageBreakBefore: true } : {}),
    }),
  );
  const blocks = toBlocks(elements, a4);
  const ranges = findPageRanges(blocks, a4.linesPerPage);
  const pages = placePages(blocks, ranges).map(({ lines, marginTexts }) =>
    [...lines, ...marginTexts]
      .sort((a, b) => a.row - b.row)
      .map(({ spans }) => spans.map(({ text }) => text).join("")),
  );
  const broken = ranges.flatMap((range, i) => (range.breaksRules ? [i] : []));
  return { pages, broken };
}
const fill = (count: number): Draft => [
  "action",
  "a\n".repeat(count - 1) + "a",
];

test("a Transition may start the screenplay", () => {
  const { pages, broken } = layOut(["transition", "Mờ dần lên:"], fill(80));
  assert.equal(pages[0]?.[0], "MỜ DẦN LÊN:");
  assert.deepEqual(broken, []);
});

test("a manual page break on the first element adds no empty page", () => {
  assert.equal(layOut(["action", "a", "new page"]).pages.length, 1);
});

test("empty elements at the end add no page, even with a manual page break", () => {
  const { pages } = layOut(["action", "a"], ["action", "", "new page"]);
  assert.deepEqual(pages, [["a"]]);
});

test("what has to be followed by something may end the screenplay", () => {
  for (const type of ["sceneHeading", "shot", "character"] as const) {
    const { pages, broken } = layOut(fill(56), [type, "b"]);
    assert.equal(pages.length, 1);
    assert.deepEqual(broken, []);
  }
});

test("a manual page break in a speech adds (MORE) and the repeated name", () => {
  const { pages } = layOut(
    ["character", "Lan"],
    ["dialogue", "a"],
    ["dialogue", "b", "new page"],
  );
  assert.deepEqual(pages, [
    ["LAN", "a", "(MORE)"],
    ["LAN (CONT'D)", "b"],
  ]);
});

test("a manual page break right after the name generates nothing", () => {
  const { pages } = layOut(["character", "Lan"], ["dialogue", "a", "new page"]);
  assert.deepEqual(pages, [
    ["LAN"],
    ["a"],
  ]);
});

test("a speech that starts on the page after its name is continued as usual", () => {
  const { pages, broken } = layOut(
    ["character", "Lan"],
    ["dialogue", "a\n".repeat(79) + "a", "new page"],
  );
  assert.deepEqual(
    pages.map((page) => [page[0], page.at(-1), page.length]),
    [
      ["LAN", "LAN", 1],
      ["a", "(MORE)", 58],
      ["LAN (CONT'D)", "a", 24],
    ],
  );
  assert.deepEqual(broken, []);
});

test("a manual page break in a speech on a full page leaves out only (MORE)", () => {
  const { pages } = layOut(
    ["character", "Lan"],
    ["dialogue", "a\n".repeat(56) + "a"],
    ["dialogue", "b", "new page"],
  );
  assert.deepEqual(
    pages.map(({ length }) => length),
    [58, 2],
  );
  assert.ok(!pages.flat().includes("(MORE)"));
  assert.equal(pages[1]?.[0], "LAN (CONT'D)");
});

test("an empty element may separate a Scene Heading from the end of the page", () => {
  const { pages } = layOut(
    fill(54),
    ["sceneHeading", "b"],
    ["action", ""],
    fill(9),
  );
  assert.equal(pages[0]?.filter((text) => text === "B").length, 1);
});

test("speech without a name is cut without generated text", () => {
  for (const name of [[], [["character", " "]]] as Draft[][]) {
    const { pages } = layOut(...name, ["dialogue", "a\n".repeat(80) + "a"]);
    assert.equal(pages.length, 2);
    assert.ok(!pages.flat().some((text) => /MORE|CONT/.test(text)));
  }
});

test("a page may end between any two Shots, Subheaders and Specials", () => {
  const types = ["shot", "subheader", "special"] as const;
  for (const first of types)
    for (const second of types) {
      // The first one is on line 57, so the second has no room.
      const { pages, broken } = layOut(fill(55), [first, "b"], [second, "c"]);
      assert.deepEqual(pages[1], ["C"]);
      assert.deepEqual(broken, []);
    }
});

test("the last Shot in a row stays with what follows it", () => {
  for (const next of ["action", "sceneHeading", "character"] as const) {
    const { pages } = layOut(
      fill(53),
      ["special", "b"],
      ["shot", "c"],
      [next, "d"],
    );
    assert.equal(pages[0]?.at(-1), "B");
    assert.equal(pages[1]?.[0], "C");
  }
});

test("a Scene Heading stays with the Shot after it", () => {
  const { pages } = layOut(
    fill(53),
    ["sceneHeading", "b"],
    ["shot", "c"],
    ["shot", "d"],
    fill(2),
  );
  // Line 55 and 57: the page may end after the first Shot.
  assert.equal(pages[0]?.filter((text) => text === "C").length, 1);
  const moved = layOut(fill(55), ["sceneHeading", "b"], ["shot", "c"], fill(2));
  assert.equal(moved.pages[0]?.length, 55);
});

test("a montage longer than a page keeps the rules", () => {
  const shots = Array.from({ length: 40 }, (): Draft => ["shot", "b"]);
  const { pages, broken } = layOut(...shots, fill(2));
  assert.equal(pages[0]?.length, 29);
  assert.deepEqual(broken, []);
});

test("a name longer than a page is cut and loses nothing", () => {
  const { pages } = layOut(
    ["character", "b\n".repeat(69) + "b"],
    ["dialogue", "a\n".repeat(69) + "a"],
  );
  assert.equal(pages.flat().length, 140);
});

test("a Shot longer than a page is cut and loses nothing", () => {
  const { pages, broken } = layOut(["shot", "b\n".repeat(99) + "b"]);
  assert.equal(pages.flat().length, 100);
  assert.deepEqual(broken, [0]);
});
