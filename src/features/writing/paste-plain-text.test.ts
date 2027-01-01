import { Editor } from "@tiptap/core";
import { history } from "@tiptap/pm/history";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ELEMENT_TYPES, type ElementType } from "../../core/element-types";
import type { ScreenplayElement } from "../../core/screenplay";
import { fromEditorDocument, toEditorContent } from "./conversion";
import { editorExtensions } from "./editor-extensions";
import { elementNodes } from "./elements-in-document";
import { separateSelection } from "./own-step";
import { pastePlainText } from "./paste-plain-text";
import { redo, stepsToUndo, undo } from "./undo-redo";
import { uniqueElementIds } from "./unique-element-ids";

const { schema, extensionManager } = new Editor({
  element: null,
  content: toEditorContent([{ id: "1", type: "action", content: [] }]),
  extensions: editorExtensions,
  enableCoreExtensions: false,
  injectCSS: false,
});

type Place = [element: number, offset: number];

function element(
  id: string,
  type: ElementType,
  text = "",
  rest: Partial<ScreenplayElement> = {},
): ScreenplayElement {
  return { id, type, content: text ? [{ text }] : [], ...rest };
}

const NEW_ID = expect.stringMatching(
  /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/,
) as string;

function open(elements: ScreenplayElement[], from: Place, to = from) {
  const doc = schema.nodeFromJSON(toEditorContent(elements));
  const [anchor, head] = [from, to].map(([index, offset]) => {
    const found = elementNodes(doc)[index];
    if (!found) throw new Error(`no element ${index}`);
    return found.position + 1 + offset;
  }) as [number, number];
  return EditorState.create({
    doc,
    selection: TextSelection.create(doc, anchor, head),
    plugins: extensionManager.plugins,
  });
}

const read = (state: EditorState) => fromEditorDocument(state.doc);

/** Sends an event of the webview to the plugins of the real editor. */
function send(
  state: EditorState,
  type: "paste" | "drop" | "dragover",
  data: Record<string, string>,
  { composing = false } = {},
) {
  let next = state;
  let isPrevented = false;
  const transfer = {
    getData: (format: string) => data[format] ?? "",
    dropEffect: "move",
  };
  const event = {
    preventDefault: () => (isPrevented = true),
    clipboardData: transfer,
    dataTransfer: transfer,
  };
  const view = {
    state,
    composing,
    dispatch: (tr: Transaction) => {
      const composition = { id: undefined, isStarting: false };
      next = next.apply(separateSelection(next, tr, composition));
    },
  } as unknown as EditorView;
  const isHandled = state.plugins.some((plugin) =>
    plugin.props.handleDOMEvents?.[type]?.call(plugin, view, event as never),
  );
  // Otherwise the editor or the webview would act on the event as well.
  expect([isHandled, isPrevented]).toEqual([true, true]);
  return { state: next, elements: read(next), transfer };
}

const paste = (state: EditorState, text: string) =>
  send(state, "paste", { "text/plain": text });

describe.each(ELEMENT_TYPES)("pasting into %s", (type) => {
  const start = [element("1", type, "ab"), element("2", "shot", "c")];

  test("one line goes in at the cursor", () => {
    const { state, elements } = paste(open(start, [0, 1]), "Mưa. ");
    expect(elements).toEqual([element("1", type, "aMưa. b"), start[1]]);
    expect(state.selection.$head.parentOffset).toBe(6);
  });

  test("later lines become elements of the same type with new IDs", () => {
    const { state, elements } = paste(open(start, [0, 1]), "một\r\nhai\r\nba");
    expect(elements).toEqual([
      element("1", type, "amột"),
      element(NEW_ID, type, "hai"),
      element(NEW_ID, type, "bab"),
      start[1],
    ]);
    expect(new Set(elements.map(({ id }) => id)).size).toBe(4);
    const { $head, empty } = state.selection;
    expect([empty, $head.parent.attrs.id, $head.parentOffset]).toEqual([
      true,
      elements[2]?.id,
      2,
    ]);
  });
});

test("blank lines, also with only spaces, add no elements", () => {
  const start = open([element("1", "dialogue", "a")], [0, 1]);
  const text = "\n một\n\n  \n\u00a0\t\nhai\n\n";
  expect(paste(start, text).elements).toEqual([
    element("1", "dialogue", "a một"),
    element(NEW_ID, "dialogue", "hai"),
  ]);
});

test("foreign styling never comes in, and the text is in NFC", () => {
  const { elements } = send(open([element("1", "action")], [0, 0]), "paste", {
    "text/plain": "Tiếng  Việt".normalize("NFD"),
    "text/html": '<h1 style="color: red"><strong>Tiếng Việt</strong></h1>',
  });
  expect(elements).toEqual([
    element("1", "action", "Tiếng  Việt".normalize("NFC")),
  ]);
});

test("the text takes the formatting that typing there would have", () => {
  const start = open(
    [{ id: "1", type: "action", content: [{ text: "đậm", marks: ["bold"] }] }],
    [0, 3],
  );
  expect(paste(start, " a\nb").elements.map(({ content }) => content)).toEqual([
    [{ text: "đậm a", marks: ["bold"] }],
    [{ text: "b", marks: ["bold"] }],
  ]);
});

test("only the first line has the page break, and all are centered", () => {
  const values = { centered: true, pageBreakBefore: true };
  const start = open([element("1", "action", "", values)], [0, 0]);
  expect(paste(start, "a\nb").elements).toEqual([
    element("1", "action", "a", values),
    element(NEW_ID, "action", "b", { centered: true }),
  ]);
});

test("a Parenthetical drops parentheses around a whole line", () => {
  const empty = open([element("1", "parenthetical")], [0, 0]);
  expect(paste(empty, "(a)\n(b)").elements).toEqual([
    element("1", "parenthetical", "a"),
    element(NEW_ID, "parenthetical", "b"),
  ]);
  const withText = open([element("1", "parenthetical", "nói ")], [0, 4]);
  expect(paste(withText, "(khẽ)").elements).toEqual([
    element("1", "parenthetical", "nói (khẽ)"),
  ]);
  // Nothing is left to paste, so there is no step to undo either.
  expect(paste(empty, "()").state).toBe(empty);
  expect(paste(empty, "()\n(a)\n()\n(b)").elements).toEqual([
    element("1", "parenthetical", "a"),
    element(NEW_ID, "parenthetical", "b"),
  ]);
  const line = [element("1", "parenthetical", "khẽ")];
  const selected = open(line, [0, 0], [0, 3]);
  expect(paste(selected, "()").state).toBe(selected);
});

describe("with text selected", () => {
  const scene = [
    element("1", "action", "một"),
    element("2", "sceneHeading", "bếp"),
  ];

  test.each<[from: Place, to: Place, text: string, left: ScreenplayElement[]]>([
    [[0, 1], [0, 2], "x", [element("1", "action", "mxt"), ...scene.slice(1)]],
    [[0, 1], [1, 1], "x", [element("1", "action", "mxếp")]],
    [[0, 0], [1, 1], "x", [element("2", "sceneHeading", "xếp")]],
    [
      [0, 1],
      [1, 1],
      "x\ny",
      [element("1", "action", "mx"), element(NEW_ID, "action", "yếp")],
    ],
  ])("from %j to %j, %j replaces it in one step", (from, to, text, left) => {
    const start = open(scene, from, to);
    const pasted = paste(start, text);
    expect(pasted.elements).toEqual(left);
    expect(stepsToUndo(pasted.state)).toBe(1);

    let { state } = pasted;
    const dispatch = (tr: Transaction) => (state = state.apply(tr));
    undo(state, dispatch);
    expect(read(state)).toEqual(scene);
    expect(state.selection.toJSON()).toEqual(start.selection.toJSON());
    redo(state, dispatch);
    expect(read(state)).toEqual(pasted.elements);
  });

  test("a clipboard without text deletes nothing", () => {
    const start = open(scene, [0, 0], [1, 2]);
    expect(paste(start, "").state).toBe(start);
    expect(paste(start, "\r\n").state).toBe(start);
  });
});

test("a link without other text is pasted as its address", () => {
  const start = open([element("1", "action")], [0, 0]);
  const address = "https://example.com/";
  expect(send(start, "paste", { "text/uri-list": address }).elements).toEqual([
    element("1", "action", address),
  ]);
});

describe("a paste while an input method is composing", () => {
  const scene = [element("1", "dialogue", "tieng"), element("2", "action")];

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** An editor in the middle of a word, with its own paste plugin. */
  function composeWord() {
    const plugin = pastePlainText();
    const view = {
      state: EditorState.create({
        doc: schema.nodeFromJSON(toEditorContent(scene)),
        selection: open(scene, [0, 5]).selection,
        plugins: [history({ newGroupDelay: 500 }), uniqueElementIds(), plugin],
      }),
      composing: true,
      isDestroyed: false,
      dispatch: (tr: Transaction) => {
        view.state = view.state.apply(tr);
      },
    };
    return {
      view,
      paste: (text: string) => {
        const event = {
          preventDefault: () => undefined,
          clipboardData: {
            getData: (format: string) => (format === "text/plain" ? text : ""),
          },
        } as unknown as ClipboardEvent;
        const { handleDOMEvents } = plugin.props;
        handleDOMEvents?.paste?.call(
          plugin,
          view as unknown as EditorView,
          event,
        );
      },
    };
  }

  // No event tells the plugin: the editor can also end a composition by itself.
  test("waits for the end of the word, and goes in once", () => {
    const { view, paste } = composeWord();
    paste(" x");
    vi.advanceTimersByTime(5000);
    expect(read(view.state)).toEqual(scene);
    view.composing = false;
    vi.advanceTimersByTime(1000);
    const pasted = [element("1", "dialogue", "tieng x"), scene[1]];
    expect(read(view.state)).toEqual(pasted);

    view.composing = true;
    vi.advanceTimersByTime(1000);
    view.composing = false;
    vi.advanceTimersByTime(1000);
    expect(read(view.state)).toEqual(pasted);
  });

  test("gives the editor time to read the last letters", () => {
    const { view, paste } = composeWord();
    paste(" x");
    vi.advanceTimersByTime(49);
    view.composing = false;
    vi.advanceTimersByTime(21);
    expect(read(view.state)).toEqual(scene);
  });

  test("several pastes go in one after another, each as its own step", () => {
    const { view, paste } = composeWord();
    paste(" a\nb");
    paste("c");
    // An image, for example.
    paste("");
    view.composing = false;
    // The composition has ended, but the first two are still waiting.
    paste("d");
    vi.runAllTimers();
    expect(read(view.state)).toEqual([
      element("1", "dialogue", "tieng a"),
      element(NEW_ID, "dialogue", "bcd"),
      scene[1],
    ]);
    expect(stepsToUndo(view.state)).toBe(3);
  });

  test("goes in behind the word, whatever follows it", () => {
    const { view, paste } = composeWord();
    const write = (text: string, from: number, to: number, isWord: boolean) => {
      const tr = view.state.tr.insertText(text, from, to);
      view.dispatch(isWord ? tr.setMeta("composition", 1) : tr);
    };
    paste(" x");
    paste("y");
    // The word goes on after the paste was asked for.
    write("iếng", 2, 6, true);
    write("s", 6, 6, true);
    view.composing = false;
    write("!", 7, 7, false);
    const line = view.state.selection.head;
    view.dispatch(view.state.tr.split(line));
    write("z", line + 2, line + 2, false);
    vi.runAllTimers();
    expect(read(view.state).map(({ content }) => content[0]?.text)).toEqual([
      "tiếngs xy!",
      "z",
      undefined,
    ]);
    // The cursor stays where the writer went on.
    expect(view.state.selection.$head.parent.textContent).toBe("z");
  });

  test("leaves text alone that is selected by then", () => {
    const { view, paste } = composeWord();
    paste(" x");
    const { tr, doc } = view.state;
    view.dispatch(tr.setSelection(TextSelection.create(doc, 1, 4)));
    view.composing = false;
    vi.runAllTimers();
    expect(read(view.state)).toEqual([
      element("1", "dialogue", "tieng x"),
      scene[1],
    ]);
    expect(view.state.selection.toJSON()).toMatchObject({ anchor: 1, head: 4 });
  });

  test("is gone when its place is deleted", () => {
    const { view, paste } = composeWord();
    paste(" x");
    view.dispatch(view.state.tr.delete(0, 7));
    view.composing = false;
    vi.runAllTimers();
    expect(read(view.state)).toEqual([scene[1]]);
  });
});

test("dropping does nothing", () => {
  const start = open([element("1", "dialogue", "Đi.")], [0, 0], [0, 2]);
  const data = { "text/plain": "x", "text/html": "<b>x</b>" };
  expect(send(start, "drop", data).state).toBe(start);
  const dragged = send(start, "dragover", data);
  expect(dragged.state).toBe(start);
  expect(dragged.transfer.dropEffect).toBe("none");
});
