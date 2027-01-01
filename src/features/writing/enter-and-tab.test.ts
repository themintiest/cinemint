import { Editor } from "@tiptap/core";
import {
  type Command,
  EditorState,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { describe, expect, test } from "vitest";

import { ELEMENT_TYPES, type ElementType } from "../../core/element-types";
import { KEY_RULES, typeAfterEnterOnEmpty } from "../../core/enter-and-tab";
import type { ScreenplayElement } from "../../core/screenplay";
import { fromEditorDocument, toEditorContent } from "./conversion";
import { editorExtensions } from "./editor-extensions";
import { elementNodes, selectedElementNodes } from "./elements-in-document";
import { pressEnter, pressShiftEnter, pressTab } from "./enter-and-tab";

const { schema, extensionManager } = new Editor({
  element: null,
  content: toEditorContent([{ id: "1", type: "action", content: [] }]),
  extensions: editorExtensions,
  enableCoreExtensions: false,
  injectCSS: false,
});

type Place = [element: number, offset: number];

function open(
  elements: ScreenplayElement[],
  from: Place,
  to: Place = from,
): EditorState {
  const doc = schema.nodeFromJSON(toEditorContent(elements));
  const positionOf = ([index, offset]: Place) => {
    const found = elementNodes(doc)[index];
    if (!found) throw new Error(`no element ${index}`);
    return found.position + 1 + offset;
  };
  return EditorState.create({
    doc,
    selection: TextSelection.create(doc, positionOf(from), positionOf(to)),
    plugins: extensionManager.plugins,
  });
}

/** Presses a key through the keymap of the real editor. */
function press(state: EditorState, key: string, { composing = false } = {}) {
  const transactions: Transaction[] = [];
  const [name = "", ...modifiers] = key.split("-").reverse();
  const event = { key: name, shiftKey: modifiers.includes("Shift") };
  const view = {
    state,
    composing,
    dispatch: (tr: Transaction) => transactions.push(tr),
  } as unknown as EditorView;
  const handled = state.plugins.some((plugin) =>
    plugin.props.handleKeyDown?.call(plugin, view, event as KeyboardEvent),
  );
  const next = transactions.reduce((current, tr) => current.apply(tr), state);
  return { handled, transactions, state: next, elements: read(next) };
}

const read = ({ doc }: EditorState) => fromEditorDocument(doc);

/** The line of the cursor and the offset in it. */
function cursor({ selection }: EditorState) {
  const [line] = selectedElementNodes(selection);
  const id = line?.node.attrs.id as string;
  return { empty: selection.empty, id, offset: selection.$head.parentOffset };
}

function element(
  id: string,
  type: ElementType,
  text = "",
  rest: Partial<ScreenplayElement> = {},
): ScreenplayElement {
  return { id, type, content: text ? [{ text }] : [], ...rest };
}

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/;
const NEW_ID = expect.stringMatching(UUID) as string;

// Decomposed, as some input methods write it.
const TEXT = "Tiếng sấm".normalize("NFD");

describe.each(ELEMENT_TYPES)("in %s", (type) => {
  const { enter, tab, shiftEnterBreaksLine } = KEY_RULES[type];
  const below = element("2", "shot", "b");

  test("Enter at the end starts the next line", () => {
    const start = open([element("1", type, TEXT), below], [0, TEXT.length]);
    const { state, elements, transactions } = press(start, "Enter");
    expect(elements).toEqual([
      element("1", type, TEXT),
      element(NEW_ID, enter),
      below,
    ]);
    expect(cursor(state)).toEqual({
      empty: true,
      id: elements[1]?.id,
      offset: 0,
    });
    expect(transactions).toHaveLength(1);
  });

  test("Enter in the middle splits the text", () => {
    const start = open([element("1", type, "Mưa. Gió."), below], [0, 5]);
    const { state, elements, transactions } = press(start, "Enter");
    expect(elements).toEqual([
      element("1", type, "Mưa. "),
      element(NEW_ID, type, "Gió."),
      below,
    ]);
    expect(cursor(state)).toMatchObject({ id: elements[1]?.id, offset: 0 });
    expect(transactions).toHaveLength(1);
  });

  test("Enter at the start adds an empty line above and keeps the ID", () => {
    const start = open([element("1", type, TEXT), below], [0, 0]);
    const { state, elements, transactions } = press(start, "Enter");
    expect(elements).toEqual([
      element(NEW_ID, type === "sceneHeading" ? "action" : type),
      element("1", type, TEXT),
      below,
    ]);
    expect(cursor(state)).toMatchObject({ id: "1", offset: 0 });
    expect(transactions).toHaveLength(1);
  });

  test("Enter on an empty line changes only its type", () => {
    const start = open([element("1", type), below], [0, 0]);
    const { handled, elements, transactions } = press(start, "Enter");
    expect(handled).toBe(true);
    expect(elements).toEqual([
      element("1", typeAfterEnterOnEmpty(type)),
      below,
    ]);
    expect(transactions).toHaveLength(type === "action" ? 0 : 1);
  });

  test("Tab on an empty line changes only its type", () => {
    const start = open([element("1", type), below], [0, 0]);
    const { elements, transactions } = press(start, "Tab");
    expect(elements).toEqual([element("1", tab), below]);
    expect(transactions).toHaveLength(1);
  });

  test.each([0, 3, TEXT.length])(
    "Tab at offset %i adds a line and leaves the text alone",
    (offset) => {
      const start = open([element("1", type, TEXT), below], [0, offset]);
      const { state, elements, transactions } = press(start, "Tab");
      expect(elements).toEqual([
        element("1", type, TEXT),
        element(NEW_ID, tab),
        below,
      ]);
      expect(cursor(state)).toMatchObject({ id: elements[1]?.id, offset: 0 });
      expect(transactions).toHaveLength(1);
    },
  );

  test("Shift+Enter breaks the line or does nothing", () => {
    const start = open([element("1", type, "Mưa. Gió.")], [0, 5]);
    const { handled, state, elements, transactions } = press(
      start,
      "Shift-Enter",
    );
    expect(handled).toBe(true);
    expect(elements).toEqual([
      element("1", type, shiftEnterBreaksLine ? "Mưa. \nGió." : "Mưa. Gió."),
    ]);
    expect(transactions).toHaveLength(shiftEnterBreaksLine ? 1 : 0);
    expect(cursor(state).offset).toBe(shiftEnterBreaksLine ? 6 : 5);
  });
});

test("Enter after Dialogue starts a speaker, and Enter again an Action", () => {
  const start = open([element("1", "dialogue", TEXT)], [0, TEXT.length]);
  const once = press(start, "Enter");
  const twice = press(once.state, "Enter");
  expect(twice.elements).toEqual([
    element("1", "dialogue", TEXT),
    element(once.elements[1]?.id ?? "", "action"),
  ]);
});

describe("other values of an element", () => {
  const values = { centered: true, pageBreakBefore: true };

  test.each([0, 2, 3])("a split at offset %i", (offset) => {
    const start = open([element("1", "action", "HẾT", values)], [0, offset]);
    const { elements } = press(start, "Enter");
    expect(
      elements.map(({ centered, pageBreakBefore }) => [
        centered,
        pageBreakBefore,
      ]),
    ).toEqual([
      [true, true],
      [true, undefined],
    ]);
  });

  test("a page break moves above a Scene Heading with the new line", () => {
    const heading = element("1", "sceneHeading", TEXT, {
      pageBreakBefore: true,
    });
    expect(press(open([heading], [0, 0]), "Enter").elements).toEqual([
      element(NEW_ID, "action", "", { pageBreakBefore: true }),
      element("1", "sceneHeading", TEXT),
    ]);
  });

  test("Tab on an empty Action clears `centered` only", () => {
    const start = open([element("1", "action", "", values)], [0, 0]);
    expect(press(start, "Tab").elements).toEqual([
      element("1", "character", "", { pageBreakBefore: true }),
    ]);
  });

  test("formatting stays on both sides of a split", () => {
    const start = open(
      [
        {
          id: "1",
          type: "action",
          content: [{ text: "Mưa " }, { text: "to. Gió", marks: ["bold"] }],
        },
      ],
      [0, 8],
    );
    expect(
      press(start, "Enter").elements.map(({ content }) => content),
    ).toEqual([
      [{ text: "Mưa " }, { text: "to. ", marks: ["bold"] }],
      [{ text: "Gió", marks: ["bold"] }],
    ]);
  });
});

test("a line break has the formatting that typing there would have", () => {
  const start = open(
    [
      {
        id: "1",
        type: "action",
        content: [{ text: "đậm", marks: ["bold"] }, { text: "thường" }],
      },
    ],
    [0, 3],
  );
  const { state } = press(start, "Shift-Enter");
  expect(read(state.apply(state.tr.insertText("x")))[0]?.content).toEqual([
    { text: "đậm\nx", marks: ["bold"] },
    { text: "thường" },
  ]);
});

describe("with text selected", () => {
  const lines = [
    element("1", "action", "một hai"),
    element("2", "dialogue", "ba bốn"),
    element("3", "shot", "năm"),
  ];

  test("Enter replaces it with a split", () => {
    const { elements, transactions } = press(
      open(lines, [0, 3], [0, 4]),
      "Enter",
    );
    expect(elements).toEqual([
      element("1", "action", "một"),
      element(NEW_ID, "action", "hai"),
      ...lines.slice(1),
    ]);
    expect(transactions).toHaveLength(1);
  });

  test.each<[name: string, from: Place, to: Place, left: [string, string]]>([
    ["text in both", [0, 3], [2, 3], ["một", "bếp"]],
    ["only the line breaks", [0, 7], [2, 0], ["một hai", "ba bếp"]],
  ])(
    "Enter across lines keeps the ID and type of both ends: %s",
    (_name, from, to, [above, below]) => {
      const values = { pageBreakBefore: true };
      const scene = [
        element("1", "action", "một hai", { centered: true }),
        element("2", "shot"),
        element("3", "sceneHeading", "ba bếp", values),
      ];
      const { state, elements, transactions } = press(
        open(scene, from, to),
        "Enter",
      );
      expect(elements).toEqual([
        element("1", "action", above, { centered: true }),
        element("3", "sceneHeading", below, values),
      ]);
      expect(cursor(state)).toEqual({ empty: true, id: "3", offset: 0 });
      expect(transactions).toHaveLength(1);
    },
  );

  test.each(["một hai", ""])(
    "Enter from the start of a line only empties it: %j",
    (text) => {
      const values = { pageBreakBefore: true };
      const scene = [
        element("1", "action", text, values),
        element("2", "sceneHeading", "ba bếp"),
      ];
      const { state, elements } = press(open(scene, [0, 0], [1, 3]), "Enter");
      expect(elements).toEqual([
        element("1", "action", "", values),
        element("2", "sceneHeading", "bếp"),
      ]);
      expect(cursor(state)).toMatchObject({ id: "2", offset: 0 });
    },
  );

  test("Enter on a line and the empty one below keeps the first", () => {
    const values = { pageBreakBefore: true };
    const scene = [
      element("1", "dialogue", "một", values),
      element("2", "shot"),
    ];
    expect(press(open(scene, [0, 0], [1, 0]), "Enter").elements).toEqual([
      element("1", "character", "", values),
    ]);
  });

  test("Enter on whole lines empties them, and treats the line left as empty", () => {
    const { elements, transactions } = press(
      open(lines.slice(1), [0, 0], [1, 3]),
      "Enter",
    );
    expect(elements).toEqual([element("2", "character")]);
    expect(transactions).toHaveLength(1);
  });

  test("Tab adds a line after the last selected one and deletes nothing", () => {
    const { state, elements } = press(open(lines, [0, 2], [1, 2]), "Tab");
    expect(elements).toEqual([
      ...lines.slice(0, 2),
      element(NEW_ID, "parenthetical"),
      lines[2],
    ]);
    expect(cursor(state)).toMatchObject({ empty: true, id: elements[2]?.id });
  });

  test.each([0, 3])(
    "Shift+Enter across lines joins them into the first, from offset %i",
    (offset) => {
      const values = { pageBreakBefore: true };
      const scene = [
        element("1", "action", "một hai", values),
        element("2", "sceneHeading", "ba bếp"),
      ];
      const { state, elements, transactions } = press(
        open(scene, [0, offset], [1, 3]),
        "Shift-Enter",
      );
      expect(elements).toEqual([
        element("1", "action", `${"một".slice(0, offset)}\nbếp`, values),
      ]);
      expect(cursor(state)).toEqual({
        empty: true,
        id: "1",
        offset: offset + 1,
      });
      expect(transactions).toHaveLength(1);
    },
  );

  test("the line break that replaces formatted text keeps its formatting", () => {
    const start = open(
      [
        {
          id: "1",
          type: "action",
          content: [{ text: "một " }, { text: "hai", marks: ["bold"] }],
        },
      ],
      [0, 4],
      [0, 7],
    );
    expect(press(start, "Shift-Enter").elements[0]?.content).toEqual([
      { text: "một " },
      { text: "\n", marks: ["bold"] },
    ]);
  });

  test("Shift+Enter replaces it only where a line break is allowed", () => {
    expect(
      press(open(lines, [1, 2], [1, 3]), "Shift-Enter").elements[1],
    ).toEqual(element("2", "dialogue", "ba\nbốn"));
    expect(press(open(lines, [2, 0], [2, 2]), "Shift-Enter").elements).toEqual(
      lines,
    );
  });
});

describe("while an input method is composing", () => {
  const commands: [name: string, command: Command][] = [
    ["Enter", pressEnter],
    ["Tab", pressTab],
    ["Shift-Enter", pressShiftEnter],
  ];

  test.each(commands)("%s is not handled", (key) => {
    for (const text of ["", "tieng"]) {
      const start = open([element("1", "dialogue", text)], [0, text.length]);
      const pressed = press(start, key, { composing: true });
      expect(pressed.handled).toBe(false);
      expect(pressed.transactions).toEqual([]);
    }
  });
});
