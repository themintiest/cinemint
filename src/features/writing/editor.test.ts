import { type Editor, getSchema } from "@tiptap/core";
import {
  type Command,
  EditorState,
  NodeSelection,
  Selection,
  TextSelection,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { describe, expect, test } from "vitest";

import { ELEMENT_TYPES, type ElementType } from "../../core/element-types";
import type { ScreenplayElement } from "../../core/screenplay";
import { fromEditorDocument, toEditorContent } from "./conversion";
import {
  editorExtensions,
  selectAllText,
  splitElement,
} from "./editor-extensions";
import { elementNodes } from "./elements-in-document";
import { readElements } from "./read-elements";
import { selectedElementType, setElementType } from "./set-element-type";
import { uniqueElementIds } from "./unique-element-ids";

const schema = getSchema(editorExtensions);

function open(elements: ScreenplayElement[]): EditorState {
  return EditorState.create({
    doc: schema.nodeFromJSON(toEditorContent(elements)),
    plugins: [uniqueElementIds()],
  });
}

const read = (state: EditorState) => fromEditorDocument(state.doc);

/** Selects from an offset in one element to an offset in another. */
function select(
  state: EditorState,
  from: [element: number, offset: number],
  to = from,
): EditorState {
  const nodes = elementNodes(state.doc);
  const [anchor, head] = [from, to].map(([index, offset]) => {
    const found = nodes[index];
    if (!found) throw new Error(`no element ${index}`);
    return found.position + 1 + offset;
  }) as [number, number];
  return state.apply(
    state.tr.setSelection(TextSelection.create(state.doc, anchor, head)),
  );
}

function run(state: EditorState, command: Command): EditorState {
  let next = state;
  command(state, (tr) => {
    next = state.apply(tr);
  });
  return next;
}

function element(
  id: string,
  type: ElementType,
  text = "",
  rest: Partial<ScreenplayElement> = {},
): ScreenplayElement {
  return { id, type, content: text ? [{ text }] : [], ...rest };
}

const textOf = ({ content }: ScreenplayElement) =>
  content.map(({ text }) => text).join("");

describe("conversion", () => {
  const screenplay: ScreenplayElement[] = [
    element("1", "sceneHeading", "nội. bếp nhà Lan - đêm"),
    element("2", "action", "Mưa. Lan mở cửa…\n\nTiếng sấm.\n", {
      centered: true,
      pageBreakBefore: true,
    }),
    element("3", "character", "lan (V.O.)"),
    element("4", "parenthetical", "nói khẽ"),
    {
      id: "5",
      type: "dialogue",
      content: [
        { text: "Đừng " },
        { text: "ở lại", marks: ["bold", "italic"] },
        { text: " đây.  ", marks: ["underline", "strikethrough"] },
      ],
    },
    element("6", "transition", "cắt sang:"),
    element("7", "subheader", "hành lang"),
    element("8", "special", "HỒI TƯỞNG --"),
    element("9", "shot", "cận cảnh: chiếc chìa khoá"),
    element("10", "action"),
  ];

  test("to the editor and back gives the same screenplay", () => {
    expect(read(open(screenplay))).toEqual(screenplay);
  });

  test("keeps decomposed letters and U+202F exactly as typed", () => {
    const text = `${"Đường về Huế".normalize("NFD")}\u202f`;
    const elements = [element("1", "dialogue", text)];
    expect(read(open(elements))).toEqual(elements);
  });

  test("the list outside the editor is a copy", () => {
    const state = open(screenplay);
    const editor = { state } as Editor;
    (readElements(editor) as ScreenplayElement[]).pop();
    expect(readElements(editor)).toEqual(screenplay);
  });
});

describe("changing the type", () => {
  test.each(ELEMENT_TYPES)("to %s and back loses nothing", (type) => {
    const start: ScreenplayElement[] = [
      {
        id: "1",
        type: "dialogue",
        content: [{ text: "Tiếng " }, { text: "Việt", marks: ["bold"] }],
        pageBreakBefore: true,
      },
    ];
    const changed = run(open(start), setElementType(type));
    expect(read(changed)).toEqual([{ ...start[0], type }]);
    expect(read(run(changed, setElementType("dialogue")))).toEqual(start);
  });

  test("removes one pair of parentheses for a Parenthetical, across formatting", () => {
    const state = open([
      {
        id: "1",
        type: "action",
        content: [{ text: "((nói", marks: ["bold"] }, { text: " khẽ))" }],
      },
    ]);
    const changed = run(state, setElementType("parenthetical"));
    expect(read(changed)).toEqual([
      {
        id: "1",
        type: "parenthetical",
        content: [{ text: "(nói", marks: ["bold"] }, { text: " khẽ)" }],
      },
    ]);
    // It already is a Parenthetical, so the second pair stays.
    expect(read(run(changed, setElementType("parenthetical")))).toEqual(
      read(changed),
    );
  });

  test("keeps the parentheses for every other type", () => {
    const state = open([element("1", "action", "(nói khẽ)")]);
    expect(read(run(state, setElementType("dialogue")))[0]?.content).toEqual([
      { text: "(nói khẽ)" },
    ]);
  });

  test("clears `centered` and keeps the page break", () => {
    const state = open([
      element("1", "action", "HẾT", { centered: true, pageBreakBefore: true }),
    ]);
    const changed = run(state, setElementType("shot"));
    expect(read(changed)).toEqual([
      element("1", "shot", "HẾT", { pageBreakBefore: true }),
    ]);
    expect(read(run(changed, setElementType("action")))).toEqual([
      element("1", "action", "HẾT", { pageBreakBefore: true }),
    ]);
  });

  test("changes every selected element and nothing else", () => {
    const state = open([
      element("1", "action", "một"),
      element("2", "action", "(hai)"),
      element("3", "dialogue", "(ba)"),
      element("4", "shot", "bốn"),
      element("5", "action", "năm"),
    ]);
    const selected = select(state, [1, 2], [3, 1]);
    const changed = run(selected, setElementType("parenthetical"));
    expect(read(changed)).toEqual([
      element("1", "action", "một"),
      element("2", "parenthetical", "hai"),
      element("3", "parenthetical", "ba"),
      element("4", "parenthetical", "bốn"),
      element("5", "action", "năm"),
    ]);
    // Still from "h|ai" to "b|ốn", so another type can be chosen at once.
    const { $from, $to } = changed.selection;
    expect([$from.parent.textContent, $from.parentOffset]).toEqual(["hai", 1]);
    expect([$to.parent.textContent, $to.parentOffset]).toEqual(["bốn", 1]);
  });

  describe("the lines that change are those the button shows", () => {
    // Every line has its own type, so the button is only "mixed" when more
    // than one line would change.
    const lines = [
      element("1", "sceneHeading", "một"),
      element("2", "action"),
      element("3", "dialogue", "hai"),
      element("4", "character"),
      element("5", "special", "ba"),
    ];

    type Place = [element: number, offset: number];
    const cases: [name: string, from: Place, to: Place, changed: string[]][] = [
      ["a cursor in a line", [0, 1], [0, 1], ["1"]],
      ["a cursor at the start of a line", [2, 0], [2, 0], ["3"]],
      ["a cursor at the end of a line", [2, 3], [2, 3], ["3"]],
      ["a cursor in an empty line", [1, 0], [1, 0], ["2"]],
      ["a line touched at its end", [0, 3], [2, 3], ["2", "3"]],
      ["a line touched at its start", [0, 0], [2, 0], ["1", "2"]],
      ["an empty line at the start", [1, 0], [2, 3], ["3"]],
      ["an empty line at the end", [2, 0], [3, 0], ["3"]],
      ["an empty line at both ends", [1, 0], [3, 0], ["3"]],
      ["an empty line in between", [0, 1], [4, 1], ["1", "2", "3", "4", "5"]],
      // Nothing is left in these, so the line with the cursor changes.
      ["only a line break, cursor below", [0, 3], [1, 0], ["2"]],
      ["only a line break, cursor above", [1, 0], [0, 3], ["1"]],
      ["only a line break after an empty line", [1, 0], [2, 0], ["3"]],
    ];

    test.each(cases)("%s", (_name, from, to, expected) => {
      const state = select(open(lines), from, to);
      const changed = read(run(state, setElementType("shot")))
        .filter(({ type }) => type === "shot")
        .map(({ id }) => id);
      expect(changed).toEqual(expected);

      const only = lines.find(({ id }) => id === expected[0]);
      expect(selectedElementType(state.selection)).toBe(
        expected.length === 1 ? only?.type : "mixed",
      );
    });
  });

  test("does nothing while an input method is composing", () => {
    const state = open([element("1", "action", "(tieng")]);
    const view = { composing: true } as EditorView;
    const dispatched: unknown[] = [];
    const handled = setElementType("shot")(
      state,
      (tr) => dispatched.push(tr),
      view,
    );
    expect(handled).toBe(false);
    expect(dispatched).toEqual([]);
  });

  test("the type of the selection is shown, or that it is mixed", () => {
    const state = open([
      element("1", "action", "một"),
      element("2", "action", "hai"),
      element("3", "shot", "ba"),
    ]);
    const shown = (from: [number, number], to = from) =>
      selectedElementType(select(state, from, to).selection);
    expect(shown([2, 1])).toBe("shot");
    expect(shown([0, 1], [1, 1])).toBe("action");
    expect(shown([0, 1], [2, 1])).toBe("mixed");
  });
});

describe("IDs", () => {
  const ids = (state: EditorState) => read(state).map(({ id }) => id);

  test("a split gives the second part a new ID and no page break", () => {
    const state = open([
      element("1", "action", "Mưa. Gió.", { pageBreakBefore: true }),
    ]);
    const [first, second] = read(run(select(state, [0, 5]), splitElement));
    expect(first).toEqual(
      element("1", "action", "Mưa. ", { pageBreakBefore: true }),
    );
    expect(second).toEqual(element(second?.id ?? "", "action", "Gió."));
    expect(second?.id).toMatch(/^[\da-f-]{36}$/);
  });

  test("a copied element gets a new ID, and the first one keeps its own", () => {
    const state = open([element("1", "shot", "a"), element("2", "shot", "b")]);
    const copied = state.apply(
      state.tr.insert(state.doc.content.size, state.doc.content),
    );
    expect(read(copied).map(textOf)).toEqual(["a", "b", "a", "b"]);
    expect(ids(copied).slice(0, 2)).toEqual(["1", "2"]);
    expect(new Set(ids(copied)).size).toBe(4);
  });

  test("a line cannot be selected as a block, which typing would replace", () => {
    const { doc } = open([element("1", "dialogue", "a")]);
    expect(NodeSelection.isSelectable(doc.child(0))).toBe(false);
  });

  test("typing changes no ID", () => {
    const state = select(open([element("1", "shot", "a")]), [0, 1]);
    expect(ids(state.apply(state.tr.insertText("ế")))).toEqual(["1"]);
  });

  test("deleting everything keeps the first element", () => {
    const state = run(
      open([element("1", "sceneHeading", "a"), element("2", "shot", "b")]),
      selectAllText,
    );
    const deleted = state.apply(state.tr.deleteSelection());
    expect(read(deleted)).toEqual([element("1", "sceneHeading")]);
    expect(deleted.selection.eq(Selection.atStart(deleted.doc))).toBe(true);
  });
});
