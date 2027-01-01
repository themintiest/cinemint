import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";
import { describe, expect, test } from "vitest";

import type { ElementType } from "../../core/element-types";
import { DEFAULT_PAGE_STYLE } from "../../core/page-style";
import type { TextRun } from "../../core/screenplay";
import { toEditorContent } from "./conversion";
import { editorExtensions } from "./editor-extensions";
import { elementNodes } from "./elements-in-document";
import { lineBreaks, wordsToMark } from "./line-breaks";
import { setElementType } from "./set-element-type";

const schema = getSchema(editorExtensions);

function docOf(type: ElementType, ...content: TextRun[]) {
  return schema.nodeFromJSON(toEditorContent([{ id: "1", type, content }]));
}

/** The marked parts as text, each with its classes after "unbroken". */
function marked(type: ElementType, ...content: TextRun[]): string[] {
  const element = elementNodes(docOf(type, ...content))[0]?.node;
  if (!element) throw new Error("no element");
  return wordsToMark(element, DEFAULT_PAGE_STYLE).map(
    ({ from, to, className }) =>
      element.textContent.slice(from, to) +
      className.replace("unbroken", "").replaceAll(" unbroken-", " +"),
  );
}

describe("words that need help", () => {
  test.each([
    "Lan",
    "“Đừng đi!”",
    "(nhìn Lan)",
    "chờ… đã.",
    "10:30, 1.5",
    "Đường về Huế".normalize("NFD"),
    // Nothing comes before or after the dash, so nothing can break.
    "nội – đêm - mưa",
  ])("%j has none", (text) => {
    expect(marked("action", { text })).toEqual([]);
  });

  test.each([
    "Lan-Mai",
    "-Đi",
    "chậm—rãi",
    "đi…rồi",
    "sao?không",
    "và/hoặc",
    "a|b",
    "ngoan\u00adngoãn",
    "Coca-Cola®",
    "và-♥-rồi",
    "Lan-Mai🙂",
    "漢-字",
    "ＡＢ",
  ])("%j stays in one piece", (text) => {
    expect(marked("action", { text: `Một ${text} hai` })).toEqual([text]);
  });

  test("formatting inside a word does not let it break", () => {
    expect(
      marked(
        "action",
        { text: "Một Lan-" },
        { text: "Mai", marks: ["bold"] },
        { text: "-Anh hai" },
      ),
    ).toEqual(["Lan-", "Mai +joined", "-Anh +joined"]);
  });

  test("a word longer than the line is cut where the line is full", () => {
    const text = "a".repeat(80);
    expect(marked("dialogue", { text: `x ${text}` })).toEqual([
      `${"a".repeat(35)} +cut`,
      `${"a".repeat(35)} +cut`,
      "a".repeat(10),
    ]);
  });

  test("a cut inside formatting is only at the end of the line", () => {
    expect(
      marked(
        "dialogue",
        { text: "a".repeat(20) },
        { text: "b".repeat(20), marks: ["italic"] },
      ),
    ).toEqual(["a".repeat(20), `${"b".repeat(15)} +joined +cut`, "bbbbb"]);
  });

  test("the parentheses of a Parenthetical count", () => {
    const text = "a".repeat(23);
    expect(marked("parenthetical", { text })).toEqual([]);
    // With 24 letters the line is full, and the ")" goes on alone.
    expect(marked("parenthetical", { text: `${text}a` })).toEqual([
      `${text}a +cut`,
    ]);
  });

  test.each([
    "漢",
    "か",
    "한",
    "Ａ",
    "！",
    "、",
    "🙂",
    "🇻🇳",
    "❤️",
    "★",
    "✓",
    "→",
    "1️⃣",
    "#️⃣",
    "©️",
  ])(
    "a long row of %s is left to the webview, because it may be too wide",
    (letter) => {
      // Fewer letters than the count, and still too wide for the line.
      expect(marked("dialogue", { text: letter.repeat(30) })).toEqual([]);
      expect(marked("dialogue", { text: letter.repeat(80) })).toEqual([]);
      // A part that would fit does not stand between parts that do not.
      expect(
        marked("dialogue", { text: "a".repeat(40) + letter.repeat(40) }),
      ).toEqual([]);
    },
  );

  test("one wide letter does not let a word break that fits", () => {
    const text = "xin-chào-các-bạn-nhé-mọi-người🙂";
    expect(marked("dialogue", { text })).toEqual([text]);
    expect(marked("dialogue", { text: `${"a-".repeat(20)}🙂` })).toEqual([
      `${"a-".repeat(17)}a +cut`,
      "-a-a-🙂",
    ]);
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
    expect(shown(state)).toEqual(["Lan-Mai"]);
    state = state.apply(state.tr.insertText(" ", 4, 5));
    expect(shown(state)).toEqual([]);
  });

  test("another type has another length", () => {
    let state = open("action", "a".repeat(40));
    expect(shown(state)).toEqual([]);
    setElementType("dialogue")(state, (tr) => {
      state = state.apply(tr);
    });
    expect(shown(state)).toEqual(["a".repeat(35), "a".repeat(5)]);
  });

  test("nothing is marked anew until an input method has finished", () => {
    let state = open("action", "Lan-Mai x");
    state = state.apply(composed(state.tr.insertText("a-", 10)));
    expect(shown(state)).toEqual(["Lan-Mai"]);
    // Letters composed at the end of a marked word belong to its span.
    state = state.apply(composed(state.tr.insertText("n", 8)));
    expect(shown(state)).toEqual(["Lan-Main"]);
    state = state.apply(composed(state.tr.insertText("b", 13)));

    state = state.apply(state.tr);
    expect(shown(state)).toEqual(["Lan-Main", "xa-b"]);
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
