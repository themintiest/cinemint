import { getSchema } from "@tiptap/core";
import { history, undo, undoDepth } from "@tiptap/pm/history";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";
import { describe, expect, test } from "vitest";

import type { ElementType } from "../../core/element-types";
import { DEFAULT_PAGE_STYLE } from "../../core/page-style";
import type { TextRun } from "../../core/screenplay";
import { fromEditorDocument, toEditorContent } from "./conversion";
import { editorExtensions } from "./editor-extensions";
import { elementNodes } from "./elements-in-document";
import { lineBreaks, partsToJoin } from "./line-breaks";
import { setElementType } from "./set-element-type";

const schema = getSchema(editorExtensions);

function docOf(type: ElementType, ...content: TextRun[]) {
  return schema.nodeFromJSON(toEditorContent([{ id: "1", type, content }]));
}

/** The text with "|" before each part that is held to the letter before it. */
function joined(...content: TextRun[]): string {
  const element = elementNodes(docOf("action", ...content))[0]?.node;
  if (!element) throw new Error("no element");
  let text = element.textContent;
  for (const { from } of partsToJoin(element, DEFAULT_PAGE_STYLE).reverse()) {
    text = `${text.slice(0, from)}|${text.slice(from)}`;
  }
  return text;
}

describe("words that need help", () => {
  test.each([
    "Lan",
    "“Đừng đi!”",
    "(nhìn Lan)",
    "chờ… đã.",
    "10:30, 1.5",
    "Đường về Huế".normalize("NFD"),
    "a".repeat(200),
    // Nothing comes before or after the dash, so nothing can break.
    "nội – đêm - mưa",
  ])("%j has none", (text) => {
    expect(joined({ text })).toBe(text);
  });

  test.each([
    ["Lan-Mai", "Lan-|Mai"],
    ["-Đi", "-|Đi"],
    ["chậm—rãi", "chậm|—|rãi"],
    ["đi…rồi", "đi…|rồi"],
    ["sao?không", "sao?|không"],
    ["và/hoặc", "và|/|hoặc"],
    ["a|b", "a|||b"],
    ["Coca-Cola®", "Coca-|Cola|®"],
    ["漢字", "漢|字"],
    ["ＡＢ", "Ａ|Ｂ"],
    ["🇻🇳🙂", "🇻🇳|🙂"],
    ["1️⃣-a", "1️⃣|-|a"],
  ])("%j is held together as %j", (text, expected) => {
    expect(joined({ text: `Một ${text} hai` })).toBe(`Một ${expected} hai`);
  });

  test("a letter keeps its accents", () => {
    const text = "ế-ế-b\u0302".normalize("NFD");
    expect(
      joined({ text })
        .split("|")
        .map((part) => part.normalize()),
    ).toEqual(["ế-", "ế-", "b\u0302"]);
  });

  test("formatting inside a word does not let it break", () => {
    expect(
      joined(
        { text: "Một Lan-" },
        { text: "Mai", marks: ["bold"] },
        { text: "-Anh hai" },
      ),
    ).toBe("Một Lan-|Mai-|Anh hai");
  });

  test.each(["\u200b", "\u2028", "\u2029", "\u0085", "\u3000"])(
    "%j, which breaks despite a joiner, cannot break a word",
    (invisible) => {
      const parts = (text: string) => {
        const element = elementNodes(docOf("action", { text }))[0]?.node;
        if (!element) throw new Error("no element");
        return partsToJoin(element, DEFAULT_PAGE_STYLE).map(
          ({ from, to, isUnbroken }) => [
            element.textContent.slice(from, to),
            isUnbroken,
          ],
        );
      };
      // Only up to the next letter, so that a long word can still be cut.
      expect(parts(`x bbb${invisible}cccc`)).toEqual([[`${invisible}c`, true]]);
      expect(parts(`x b${invisible}${invisible}c-d`)).toEqual([
        [`${invisible}${invisible}c`, true],
        ["d", false],
      ]);
      // At the end of a word a space follows, where a line may break.
      expect(parts(`x bbb${invisible} c`)).toEqual([[invisible, true]]);
    },
  );

  test("no part starts with a word, where a line could start", () => {
    for (const text of ["-a -b —c", "漢 字", "a\n-b\n\n—", "(-a) \u202f-a"]) {
      expect(joined({ text })).not.toMatch(/(?:^|[ \n])\|/);
    }
  });
});

describe("while the writer types", () => {
  const plugin = lineBreaks(DEFAULT_PAGE_STYLE);
  const open = (type: ElementType, text: string) =>
    EditorState.create({ doc: docOf(type, { text }), plugins: [plugin] });
  const shown = (state: EditorState) => {
    const set = plugin.props.decorations?.call(plugin, state) as DecorationSet;
    return set.find().map(({ from, to }) => state.doc.textBetween(from, to));
  };
  const marks = (state: EditorState) => {
    const set = plugin.props.decorations?.call(plugin, state) as DecorationSet;
    return set
      .find()
      .map(({ from, to }) => [from, to])
      .sort(([a = 0], [b = 0]) => a - b);
  };
  const composed = (tr: Transaction) => tr.setMeta("composition", 1);

  test("the marks follow the text", () => {
    let state = open("action", "Lan Mai");
    expect(shown(state)).toEqual([]);
    state = state.apply(state.tr.insertText("-", 4, 5));
    expect(shown(state)).toEqual(["Mai"]);
    state = state.apply(state.tr.insertText(" ", 4, 5));
    expect(shown(state)).toEqual([]);
  });

  test("a word longer than the line is not held together where it is cut", () => {
    const startsOf = (type: ElementType) => {
      const set = plugin.props.decorations?.call(
        plugin,
        open(type, `ab ${"-".repeat(80)}`),
      ) as DecorationSet;
      return set.find().map(({ from }) => from - 1 - "ab ".length);
    };
    const all = Array.from({ length: 79 }, (_, index) => index + 1);
    const without = (...cuts: number[]) =>
      all.filter((offset) => !cuts.includes(offset));
    expect(startsOf("dialogue")).toEqual(without(35, 70));
    expect(startsOf("action")).toEqual(without(57));
    // The "(" takes one place on the first line, and the text starts after it.
    expect(startsOf("parenthetical")).toEqual(without(24, 48, 72));
  });

  test.each([
    "\u200b",
    "\ufeff",
    "\u200e",
    "\u00ad",
    "漢",
    "★",
    "🙂",
    "ß",
    "b\u0302",
  ])("after %j the cut is not known, so every part is held", (letter) => {
    const line = (before: string) => {
      const start = before + "a".repeat(34 - before.length);
      return shown(open("dialogue", `x ${start}-${"b".repeat(60)}`));
    };
    // The "b" after the hyphen starts the second line.
    expect(line("")).toEqual([]);
    expect(line("ế")).toEqual([]);
    expect(line(letter).at(-1)).toBe("b".repeat(60));
  });

  test("another type has lines of another length", () => {
    let state = open("action", "-".repeat(40));
    expect(shown(state)).toHaveLength(39);
    setElementType("dialogue")(state, (tr) => {
      state = state.apply(tr);
    });
    expect(shown(state)).toHaveLength(38);
  });

  test("nothing is marked anew until an input method has finished", () => {
    let state = open("action", "Lan-Mai x");
    state = state.apply(composed(state.tr.insertText("a-", 10)));
    expect(shown(state)).toEqual(["Mai"]);
    // Letters composed at the end of a marked word belong to its span.
    state = state.apply(composed(state.tr.insertText("n", 8)));
    expect(shown(state)).toEqual(["Main"]);
    state = state.apply(composed(state.tr.insertText("b", 13)));

    state = state.apply(state.tr);
    expect(shown(state)).toEqual(["Main", "b"]);
  });

  test("the marks add nothing to the text or to the undo history", () => {
    let state = EditorState.create({
      doc: docOf("action", { text: "x" }),
      plugins: [history(), plugin],
    });
    const undoOnce = () => {
      undo(state, (tr) => {
        state = state.apply(tr);
      });
    };
    state = state.apply(composed(state.tr.insertText(" Lan-", 2)));
    state = state.apply(composed(state.tr.insertText("Mai", 7)));
    // The transaction that marks the word once the input method has finished.
    state = state.apply(state.tr);
    expect(shown(state)).toEqual(["Mai"]);
    expect(undoDepth(state)).toBe(1);
    state = state.apply(state.tr.insertText("-Anh", 10));
    expect(shown(state)).toEqual(["Mai-", "Anh"]);
    expect(undoDepth(state)).toBe(1);
    expect(fromEditorDocument(state.doc)[0]?.content).toEqual([
      { text: "x Lan-Mai-Anh" },
    ]);

    undoOnce();
    expect(state.doc.textContent).toBe("x");
    expect(shown(state)).toEqual([]);
    expect(undoDepth(state)).toBe(0);
  });

  test("after any change the marks are those of a fresh start", () => {
    const texts = ["Lan-Mai ở", "a".repeat(70), "xa", "và/hoặc đi", ""];
    const doc = schema.nodeFromJSON(
      toEditorContent(
        texts.map((text, index) => ({
          id: String(index),
          type: index % 2 ? "dialogue" : "parenthetical",
          content: [{ text }],
        })),
      ),
    );
    let state = EditorState.create({ doc, plugins: [plugin] });

    // Small and repeatable: the same "random" edits in every run.
    let seed = 1;
    const random = (below: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    for (let step = 0; step < 400; step += 1) {
      const { tr } = state;
      const at = [random(tr.doc.content.size), random(tr.doc.content.size)];
      const from = TextSelection.near(tr.doc.resolve(Math.min(...at))).from;
      const elements = elementNodes(tr.doc);
      const element = elements[random(elements.length)];
      switch (random(5)) {
        case 0:
          tr.insertText(
            ["-", "a-b", " ", "ế", "b".repeat(30)][random(5)] ?? "",
            from,
          );
          break;
        case 1:
          tr.split(from);
          break;
        case 2:
          tr.deleteRange(
            from,
            Math.min(from + random(12), tr.doc.content.size),
          );
          break;
        case 3:
          if (element) {
            tr.setNodeAttribute(
              element.position,
              "elementType",
              random(2) ? "action" : "dialogue",
            );
          }
          break;
        default:
          // Moves a line: the very same node, in another place.
          if (element && elements.length > 1) {
            tr.delete(
              element.position,
              element.position + element.node.nodeSize,
            );
            tr.insert(random(2) ? 0 : tr.doc.content.size, element.node);
          }
      }
      if (random(4) === 0) composed(tr);
      state = state.apply(tr);
      if (tr.getMeta("composition") !== undefined) continue;
      const fresh = EditorState.create({ doc: state.doc, plugins: [plugin] });
      expect(marks(state)).toEqual(marks(fresh));
    }
  });
});
