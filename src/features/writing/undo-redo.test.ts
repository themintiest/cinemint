import { Editor } from "@tiptap/core";
import {
  type Command,
  EditorState,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { describe, expect, test } from "vitest";

import { ELEMENT_TYPES } from "../../core/element-types";
import { DEFAULT_PAGE_STYLE } from "../../core/page-style";
import type { ScreenplayElement } from "../../core/screenplay";
import { DEFAULT_TYPE_SHORTCUTS } from "../../core/type-shortcuts";
import { KEYBOARD_PLATFORM } from "../../shared/keyboard";
import { fromEditorDocument, toEditorContent } from "./conversion";
import { editorExtensions } from "./editor-extensions";
import { elementNodes } from "./elements-in-document";
import { createLineBreaks } from "./line-breaks";
import {
  asOwnStep,
  type CompositionState,
  deletesSelection,
  separateSelection,
} from "./own-step";
import { insertPlainText } from "./paste-plain-text";
import { setElementType } from "./set-element-type";
import { createTypeShortcuts } from "./type-shortcuts";
import {
  redo,
  stepsToRedo,
  stepsToUndo,
  undo,
  undoRedoKeys,
} from "./undo-redo";

// The editor takes the keys of the system that runs the tests.
const TRANSITION_KEY = KEYBOARD_PLATFORM === "macos" ? "Cmd-t" : "Ctrl-t";

const { schema, extensionManager } = new Editor({
  element: null,
  content: toEditorContent([{ id: "1", type: "action", content: [] }]),
  extensions: [
    ...editorExtensions,
    createTypeShortcuts(() => DEFAULT_TYPE_SHORTCUTS),
    createLineBreaks(DEFAULT_PAGE_STYLE),
  ],
  enableCoreExtensions: false,
  injectCSS: false,
});

const element = (
  id: string,
  type: ScreenplayElement["type"],
  text = "",
): ScreenplayElement => ({ id, type, content: text ? [{ text }] : [] });

/** An editor without a window, with a clock that the test moves. */
class Writer {
  state: EditorState;
  time = 1000;
  composing = false;
  composition: CompositionState = { id: undefined, isStarting: false };

  constructor(elements: ScreenplayElement[]) {
    this.state = EditorState.create({
      doc: schema.nodeFromJSON(toEditorContent(elements)),
      plugins: extensionManager.plugins,
    });
  }

  get view() {
    return {
      state: this.state,
      composing: this.composing,
      editable: true,
      dispatch: this.dispatch,
      hasFocus: () => true,
      endOfTextblock: (direction: string, { selection }: EditorState) => {
        const { parentOffset, parent } = selection.$head;
        return (
          parentOffset === (direction === "backward" ? 0 : parent.content.size)
        );
      },
    } as unknown as EditorView;
  }

  dispatch = (tr: Transaction) => {
    // What the editor does with each transaction before it applies it.
    const marked = separateSelection(this.state, tr, this.composition);
    this.composition.id = tr.getMeta("composition") ?? this.composition.id;
    this.state = this.state.apply(marked.setTime(this.time));
  };

  run(command: Command) {
    return command(this.state, this.dispatch, this.view);
  }

  wait(milliseconds: number) {
    this.time += milliseconds;
  }

  /** Types letter by letter, as quickly as a person can. */
  type(text: string, composition?: number) {
    for (const letter of text) {
      this.wait(50);
      if (composition === undefined && this.typesOverLines(letter)) continue;
      const tr = this.state.tr.insertText(letter);
      if (composition !== undefined) tr.setMeta("composition", composition);
      this.dispatch(tr);
    }
  }

  /** The editor asks its plugins first when a letter replaces a selection. */
  typesOverLines(letter: string) {
    const { from, to } = this.state.selection;
    return this.state.plugins.some((plugin) =>
      plugin.props.handleTextInput?.call(
        plugin,
        this.view,
        from,
        to,
        letter,
        () => this.state.tr,
      ),
    );
  }

  paste(text: string) {
    this.wait(50);
    this.run(insertPlainText(text));
  }

  /** The editor deletes selected lines itself before a word is composed. */
  startComposition() {
    this.composition.isStarting = true;
    const { $from, $to } = this.state.selection;
    if (!$from.sameParent($to)) this.dispatch(this.state.tr.deleteSelection());
    this.composition.isStarting = false;
  }

  /** Presses a key. Returns whether the editor handled it. */
  press(shortcut: string) {
    this.wait(50);
    const [key = "", ...modifiers] = shortcut.split("-").reverse();
    const event = {
      key,
      ctrlKey: modifiers.includes("Ctrl"),
      metaKey: modifiers.includes("Cmd"),
      shiftKey: modifiers.includes("Shift"),
    } as KeyboardEvent;
    return this.state.plugins.some((plugin) =>
      plugin.props.handleKeyDown?.call(plugin, this.view, event),
    );
  }

  /** Backspace, which the webview itself handles inside a text. */
  backspace() {
    if (this.press("Backspace")) return;
    const { from, $from } = this.state.selection;
    if ($from.parentOffset === 0) return;
    this.dispatch(this.state.tr.delete(from - 1, from));
  }

  /** What the editor does for Cut, after it has filled the clipboard. */
  cut() {
    this.wait(50);
    if (this.state.selection.empty) return;
    this.dispatch(
      this.state.tr
        .deleteSelection()
        .scrollIntoView()
        .setMeta("uiEvent", "cut"),
    );
  }

  select(anchor: number, head = anchor) {
    const { doc, tr } = this.state;
    const selection = TextSelection.between(
      doc.resolve(anchor),
      doc.resolve(head),
    );
    this.dispatch(tr.setSelection(selection));
  }

  /** The start of the text of an element, as a position. */
  startOf(index: number) {
    const found = elementNodes(this.state.doc)[index];
    if (!found) throw new Error(`no element ${index}`);
    return found.position + 1;
  }

  get elements() {
    return fromEditorDocument(this.state.doc);
  }

  get texts() {
    return this.elements.map(({ content }) =>
      content.map(({ text }) => text).join(""),
    );
  }

  /** Everything that undo and redo bring back. */
  get snapshot() {
    return {
      elements: this.elements,
      selection: this.state.selection.toJSON() as unknown,
    };
  }
}

describe("typing", () => {
  test("without a pause is one step", () => {
    const writer = new Writer([element("1", "action")]);
    writer.type("Mưa to.");
    writer.run(undo);
    expect(writer.texts).toEqual([""]);
    writer.run(redo);
    expect(writer.texts).toEqual(["Mưa to."]);
  });

  test("starts a new step after a pause", () => {
    const writer = new Writer([element("1", "action")]);
    writer.type("Mưa");
    writer.wait(600);
    writer.type(" to.");
    writer.run(undo);
    expect(writer.texts).toEqual(["Mưa"]);
  });

  test("starts a new step in another place", () => {
    const writer = new Writer([
      element("1", "action"),
      element("2", "action", "Gió."),
    ]);
    writer.type("Mưa");
    writer.select(writer.startOf(1));
    writer.type("x");
    writer.run(undo);
    expect(writer.texts).toEqual(["Mưa", "Gió."]);
  });

  test.each([undefined, 1])(
    "over a word that was just typed keeps that word, composition %s",
    (composition) => {
      const writer = new Writer([element("1", "action")]);
      writer.type("Lan");
      writer.select(writer.startOf(0) + 3, writer.startOf(0));
      const selected = writer.snapshot;
      writer.type("Mai", composition);
      expect(writer.texts).toEqual(["Mai"]);
      writer.run(undo);
      expect(writer.snapshot).toEqual(selected);
      writer.run(undo);
      expect(writer.texts).toEqual([""]);
    },
  );

  test.each<
    [name: string, from: number, line: number, offset: number, id: string]
  >([
    ["the middle of two lines", 1, 1, 2, "1"],
    ["the start of a line", 0, 1, 0, "2"],
    ["the start of a line to the middle of the next", 0, 1, 2, "2"],
    ["whole lines", 0, 2, 3, "1"],
  ])("over several lines is one step: %s", (_name, from, line, offset, id) => {
    for (const isComposed of [false, true]) {
      const writer = new Writer([
        element("1", "action"),
        element("2", "shot", "Gió."),
        element("3", "dialogue", "Đi."),
      ]);
      writer.type("Mưa");
      writer.select(writer.startOf(0) + from, writer.startOf(line) + offset);
      const selected = writer.snapshot;
      if (isComposed) writer.startComposition();
      writer.type("Mai", isComposed ? 1 : undefined);
      const replaced = writer.snapshot;
      // The line that still had text, or else the first one.
      const type = id === "1" ? "action" : "shot";
      expect(writer.elements[0]).toMatchObject({ id, type });
      writer.run(undo);
      expect(writer.snapshot).toEqual(selected);
      writer.run(redo);
      expect(writer.snapshot).toEqual(replaced);
      writer.run(undo);
      writer.run(undo);
      expect(writer.texts).toEqual(["", "Gió.", "Đi."]);
    }
  });

  test("a selection inside the word being composed does not split it", () => {
    const writer = new Writer([element("1", "action")]);
    writer.type("toi", 1);
    writer.select(writer.startOf(0) + 1, writer.startOf(0) + 2);
    writer.type("ô", 1);
    expect(writer.texts).toEqual(["tôi"]);
    writer.run(undo);
    expect(writer.texts).toEqual([""]);
  });

  test("with an input method that composes, a step never ends inside a word", () => {
    const writer = new Writer([element("1", "dialogue")]);
    writer.type("Mưa ");
    writer.wait(600);
    writer.type("t", 1);
    writer.wait(900);
    writer.type("o", 1);
    writer.wait(900);
    writer.dispatch(
      writer.state.tr
        .insertText("tố", writer.startOf(0) + 4, writer.startOf(0) + 6)
        .setMeta("composition", 1),
    );
    expect(writer.texts).toEqual(["Mưa tố"]);
    writer.run(undo);
    expect(writer.texts).toEqual(["Mưa "]);
    writer.run(redo);
    expect(writer.texts).toEqual(["Mưa tố"]);
  });

  test("with an input method that sends Backspace, undo stops around the accent", () => {
    const writer = new Writer([element("1", "dialogue")]);
    writer.type("tieng");
    writer.wait(600);
    writer.type("\u202f");
    for (let count = 0; count < 4; count += 1) writer.backspace();
    writer.type("ếng");
    expect(writer.texts).toEqual(["tiếng"]);
    writer.run(undo);
    expect(writer.texts).toEqual(["tieng"]);
    writer.run(undo);
    expect(writer.texts).toEqual([""]);
  });
});

describe("a command is a step of its own between quick typing", () => {
  const commands: [name: string, act: (writer: Writer) => void][] = [
    ["Enter", (writer) => writer.press("Enter")],
    ["Tab", (writer) => writer.press("Tab")],
    ["Shift+Enter", (writer) => writer.press("Shift-Enter")],
    ["a type shortcut", (writer) => writer.press(TRANSITION_KEY)],
    ["a type change", (writer) => writer.run(setElementType("dialogue"))],
    ["a paste", (writer) => writer.paste("một\nhai")],
  ];

  test.each(commands)("%s", (_name, act) => {
    const writer = new Writer([element("1", "action")]);
    writer.type("Mưa");
    const typed = writer.snapshot;
    act(writer);
    const changed = writer.snapshot;
    expect(changed).not.toEqual(typed);
    writer.type("to");
    const final = writer.snapshot;

    writer.run(undo);
    expect(writer.snapshot).toEqual(changed);
    writer.run(undo);
    expect(writer.snapshot).toEqual(typed);
    writer.run(undo);
    expect(writer.elements).toEqual([element("1", "action")]);
    expect(writer.run(undo)).toBe(false);

    writer.run(redo);
    writer.run(redo);
    expect(writer.snapshot).toEqual(changed);
    writer.run(redo);
    expect(writer.snapshot).toEqual(final);
    expect(writer.run(redo)).toBe(false);
  });

  const deletions: [name: string, act: (writer: Writer) => void][] = [
    ["cut", (writer) => writer.cut()],
    ["Backspace", (writer) => writer.press("Backspace")],
    ["Delete", (writer) => writer.press("Delete")],
    [
      "a deletion by the webview",
      (writer) => {
        const { from, to } = writer.state.selection;
        writer.dispatch(writer.state.tr.delete(from, to));
      },
    ],
  ];

  test.each(deletions)("deleting the selection with %s", (_name, act) => {
    const writer = new Writer([
      element("1", "action"),
      element("2", "shot", "Gió."),
    ]);
    writer.type("Mưa");
    writer.select(writer.startOf(0) + 2, writer.startOf(1) + 1);
    const selected = writer.snapshot;
    act(writer);
    const deleted = writer.snapshot;
    expect(writer.texts).toEqual(["Mưió."]);
    writer.type("x");

    writer.run(undo);
    expect(writer.snapshot).toEqual(deleted);
    writer.run(undo);
    expect(writer.snapshot).toEqual(selected);
    writer.run(undo);
    expect(writer.texts).toEqual(["", "Gió."]);
  });

  // The editor then deletes more than the selected positions: whole lines.
  test.each([
    ["the start of the next line", 1, 0],
    ["the middle of the next line", 1, 2],
    ["the end of the last line", 2, 3],
  ])("cutting from the start of a line to %s", (_name, line, offset) => {
    const writer = new Writer([
      element("1", "action"),
      element("2", "shot", "Gió."),
      element("3", "dialogue", "Đi."),
    ]);
    writer.type("Mưa");
    writer.select(writer.startOf(0), writer.startOf(line) + offset);
    const selected = writer.snapshot;
    writer.cut();
    const cut = writer.snapshot;
    writer.type("x");

    writer.run(undo);
    expect(writer.snapshot).toEqual(cut);
    writer.run(undo);
    expect(writer.snapshot).toEqual(selected);
    writer.run(undo);
    expect(writer.texts).toEqual(["", "Gió.", "Đi."]);
  });

  test("joining two lines", () => {
    const writer = new Writer([element("1", "action"), element("2", "shot")]);
    writer.type("Mưa");
    writer.select(writer.startOf(1));
    writer.type("Gió");
    writer.select(writer.startOf(1));
    const typed = writer.snapshot;
    writer.press("Backspace");
    writer.type("x");
    expect(writer.texts).toEqual(["MưaxGió"]);
    writer.run(undo);
    expect(writer.texts).toEqual(["MưaGió"]);
    writer.run(undo);
    expect(writer.snapshot).toEqual(typed);
  });

  test("an undo that removes the selected lines can be redone", () => {
    const writer = new Writer([element("1", "action", "a")]);
    writer.select(writer.startOf(0) + 1);
    writer.paste("b\nc");
    const pasted = writer.elements;
    writer.select(writer.startOf(0) + 1, writer.startOf(1) + 1);
    writer.run(undo);
    expect(writer.texts).toEqual(["a"]);
    expect(stepsToUndo(writer.state)).toBe(0);
    writer.run(redo);
    expect(writer.elements).toEqual(pasted);
  });

  test("two commands in a row are two steps", () => {
    const writer = new Writer([element("1", "dialogue", "Đi.")]);
    writer.select(writer.startOf(0) + 3);
    writer.press("Enter");
    writer.press("Enter");
    expect(writer.elements[1]?.type).toBe("action");
    writer.run(undo);
    expect(writer.elements[1]?.type).toBe("character");
    writer.run(undo);
    expect(writer.elements).toEqual([element("1", "dialogue", "Đi.")]);
  });

  test("changing the type of several elements is one step", () => {
    const lines = [
      element("1", "action", "(một)"),
      element("2", "shot", "hai"),
      element("3", "dialogue", "ba"),
    ];
    const writer = new Writer(lines);
    writer.select(writer.startOf(0), writer.startOf(2) + 2);
    writer.run(setElementType("parenthetical"));
    expect(writer.texts).toEqual(["một", "hai", "ba"]);
    writer.run(undo);
    expect(writer.elements).toEqual(lines);
    expect(stepsToUndo(writer.state)).toBe(0);
  });

  test("a new ID that the app adds belongs to the step", () => {
    const writer = new Writer([element("1", "action", "Mưa")]);
    const copy = writer.state.doc.content;
    writer.run((state, dispatch) => {
      dispatch?.(asOwnStep(state.tr.insert(state.doc.content.size, copy)));
      return true;
    });
    const copied = writer.elements;
    expect(new Set(copied.map(({ id }) => id)).size).toBe(2);
    expect(stepsToUndo(writer.state)).toBe(1);
    writer.run(undo);
    expect(writer.elements).toEqual([element("1", "action", "Mưa")]);
    writer.run(redo);
    expect(writer.elements).toEqual(copied);
  });
});

describe("redo", () => {
  test("puts the cursor in the line that Tab added, not in the one below", () => {
    const writer = new Writer([
      element("1", "action", "Mưa"),
      element("2", "action", "Gió"),
    ]);
    writer.select(writer.startOf(0) + 3);
    writer.press("Tab");
    writer.type("LAN");
    writer.run(undo);
    writer.run(undo);
    writer.run(redo);
    expect(writer.state.selection.from).toBe(writer.startOf(1));
  });

  test("moves the cursor to the line whose type changes", () => {
    const writer = new Writer([
      element("1", "action", "Mưa"),
      element("2", "action", "Gió"),
    ]);
    writer.run(setElementType("shot"));
    writer.select(writer.startOf(1) + 2);
    writer.type("x");
    writer.run(undo);
    writer.run(undo);
    writer.run(redo);
    expect(writer.state.selection.from).toBe(writer.startOf(0));
  });

  test.each<[name: string, act: (writer: Writer) => void]>([
    ["Tab", (writer) => writer.press("Tab")],
    ["cut", (writer) => writer.cut()],
    ["a type change", (writer) => writer.run(setElementType("shot"))],
  ])("and undo again bring back the selection: %s", (_name, act) => {
    const writer = new Writer([
      element("1", "action", "Mưa"),
      element("2", "action", "Gió"),
    ]);
    writer.select(writer.startOf(0), writer.startOf(0) + 3);
    const before = writer.snapshot;
    act(writer);
    const after = writer.snapshot;
    for (let count = 0; count < 3; count += 1) {
      writer.run(undo);
      expect(writer.snapshot).toEqual(before);
      writer.select(writer.startOf(1) + 1);
      writer.run(redo);
      expect(writer.snapshot).toEqual(after);
      writer.select(writer.startOf(1) + 1);
    }
  });

  test("is gone after a new edit, and not after moving the cursor", () => {
    const writer = new Writer([element("1", "action")]);
    writer.type("Mưa");
    writer.run(undo);
    writer.select(writer.startOf(0));
    expect(stepsToRedo(writer.state)).toBe(1);
    writer.type("x");
    expect(stepsToRedo(writer.state)).toBe(0);
    expect(writer.run(redo)).toBe(false);
  });
});

test("keeps the last 1,000 steps and the cursor of each", () => {
  const writer = new Writer([element("1", "dialogue", "a")]);
  const snapshots = [writer.snapshot];
  for (let count = 0; count < 1050; count += 1) {
    writer.press("Shift-Enter");
    snapshots.push(writer.snapshot);
  }
  const kept = stepsToUndo(writer.state);
  expect(kept).toBeGreaterThanOrEqual(1000);

  for (let count = 0; count < kept; count += 1) writer.run(undo);
  expect(writer.snapshot).toEqual(snapshots.at(-1 - kept));
  writer.run(redo);
  expect(writer.snapshot).toEqual(snapshots.at(-kept));
});

test("nothing happens while an input method is composing", () => {
  const writer = new Writer([element("1", "action")]);
  writer.type("Mưa");
  writer.press("Enter");
  writer.run(undo);
  const before = writer.state;
  writer.composing = true;
  expect(writer.press("Ctrl-z")).toBe(false);
  expect(writer.run(undo)).toBe(false);
  expect(writer.run(redo)).toBe(false);
  expect(writer.state).toBe(before);
});

test("typing over a selection is not a deletion", () => {
  const writer = new Writer([element("1", "action", "Mưa")]);
  writer.select(writer.startOf(0), writer.startOf(0) + 3);
  const tr = writer.state.tr.insertText("x");
  expect(deletesSelection(writer.state, tr)).toBe(false);
});

test("replacing a selection while composing is not a command", () => {
  const writer = new Writer([element("1", "action", "Mưa")]);
  writer.select(writer.startOf(0), writer.startOf(0) + 3);
  const tr = writer.state.tr.deleteSelection();
  expect(deletesSelection(writer.state, tr)).toBe(true);
  tr.setMeta("composition", 1);
  expect(deletesSelection(writer.state, tr)).toBe(false);
});

describe("keys", () => {
  const typed = () => {
    const writer = new Writer([element("1", "action")]);
    writer.type("Mưa");
    return writer;
  };
  const press = (
    writer: Writer,
    platform: "windows" | "macos",
    event: Partial<KeyboardEvent>,
  ) => {
    const plugin = undoRedoKeys(platform);
    return plugin.props.handleKeyDown?.call(
      plugin,
      writer.view,
      event as KeyboardEvent,
    );
  };

  test.each([
    ["windows", { ctrlKey: true }],
    ["macos", { metaKey: true }],
  ] as const)("on %s", (platform, modifier) => {
    const writer = typed();
    press(writer, platform, { key: "z", keyCode: 90, ...modifier });
    expect(writer.texts).toEqual([""]);
    const y = { key: "y", keyCode: 89, ...modifier };
    expect(press(writer, platform, y)).toBe(false);
    expect(writer.texts).toEqual([""]);
    const redoKey = { key: "Z", keyCode: 90, shiftKey: true, ...modifier };
    press(writer, platform, redoKey);
    expect(writer.texts).toEqual(["Mưa"]);
  });

  // ProseMirror tries a key again without Shift when nothing handles it.
  test("redo with Caps Lock never undoes", () => {
    const writer = typed();
    const event = { key: "z", keyCode: 90, ctrlKey: true, shiftKey: true };
    expect(press(writer, "windows", event)).toBe(true);
    expect(writer.texts).toEqual(["Mưa"]);
  });

  test("the keys of one system do nothing on the other", () => {
    const writer = typed();
    expect(press(writer, "macos", { key: "z", ctrlKey: true })).toBe(false);
    expect(press(writer, "windows", { key: "z", metaKey: true })).toBe(false);
  });

  test("the undo of the webview uses the history of the editor", () => {
    const writer = typed();
    const send = (inputType: string) => {
      let isPrevented = false;
      const event = {
        inputType,
        preventDefault: () => (isPrevented = true),
      } as unknown as InputEvent;
      // As the editor does, until the first plugin that handles it.
      writer.state.plugins.some((plugin) =>
        plugin.props.handleDOMEvents?.beforeinput?.call(
          plugin,
          writer.view,
          event,
        ),
      );
      return isPrevented;
    };
    expect(send("historyUndo")).toBe(true);
    expect(writer.texts).toEqual([""]);
    writer.composing = true;
    expect(send("historyRedo")).toBe(true);
    expect(writer.texts).toEqual([""]);
    writer.composing = false;
    expect(send("historyRedo")).toBe(true);
    expect(writer.texts).toEqual(["Mưa"]);
  });
});

/** Repeatable random numbers from 0 up to 1 (the mulberry32 generator). */
function randomNumbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

describe("a generated mix of edits", () => {
  const start: ScreenplayElement[] = [
    {
      ...element("1", "sceneHeading", "nội. bếp - đêm"),
      pageBreakBefore: true,
    },
    { ...element("2", "action", "Mưa to."), centered: true },
    element("3", "character", "lan"),
    element("4", "parenthetical", "(nói khẽ)"),
    {
      id: "5",
      type: "dialogue",
      content: [{ text: "Đừng " }, { text: "đi", marks: ["bold"] }],
    },
    element("6", "action"),
    element("7", "transition", "cắt sang:".normalize("NFD")),
  ];

  // The title of a failed test names its seed, and the seed repeats it.
  const seeds = Array.from({ length: 30 }, (_, index) => index + 1);

  test.each(seeds)("is undone and redone exactly, seed %i", (seed) => {
    const random = randomNumbers(seed);
    const below = (limit: number) => Math.floor(random() * limit);
    const pick = <T>(list: readonly T[]) => list[below(list.length)] as T;

    const writer = new Writer(start);
    const first = writer.elements;
    const place = () => below(writer.state.doc.content.size + 1);
    let composition = 0;

    const edits: (() => void)[] = [
      () => writer.type(pick(["Mưa", " ", "ế", "a\u0301 ", "(x)", "-- "])),
      () => writer.type(pick(["tiếng", "đi"]), (composition += 1)),
      () => {
        writer.type("\u202f");
        writer.backspace();
        writer.backspace();
        writer.type("ố");
      },
      () => writer.press("Enter"),
      () => writer.press("Tab"),
      () => writer.press("Shift-Enter"),
      () => writer.backspace(),
      () => writer.press("Delete"),
      () => writer.cut(),
      () => writer.paste(pick(["Gió", "một\nhai", "(a)\n\n(b)\nc"])),
      () => writer.run(setElementType(pick(ELEMENT_TYPES))),
      () => writer.select(place()),
      () => writer.select(place(), place()),
      () => writer.wait(600),
      () => {
        // A copy, whose elements get new IDs.
        const nodes = elementNodes(writer.state.doc);
        const { node } = pick(nodes);
        const { position } = pick(nodes);
        writer.dispatch(asOwnStep(writer.state.tr.insert(position, node)));
      },
      () => writer.run(undo),
      () => writer.run(redo),
    ];
    for (let count = 0; count < 300; count += 1) pick(edits)();

    while (stepsToRedo(writer.state) > 0) writer.run(redo);
    const last = writer.elements;
    const steps = stepsToUndo(writer.state);
    expect(steps).toBeGreaterThan(20);

    const walk = (command: Command) =>
      Array.from({ length: steps }, () => {
        writer.run(command);
        return writer.snapshot;
      });
    const undone = walk(undo);
    expect(stepsToUndo(writer.state)).toBe(0);
    expect(writer.elements).toEqual(first);
    const redone = walk(redo);
    expect(writer.elements).toEqual(last);

    // Redo passes through the same screenplays as undo, in the other order.
    const elementsOf = (snapshots: typeof undone) =>
      snapshots.slice(0, -1).map(({ elements }) => elements);
    expect(elementsOf(redone)).toEqual(elementsOf(undone).reverse());

    // Going back and forth again also brings back every selection.
    expect(walk(undo)).toEqual(undone);
    expect(walk(redo)).toEqual(redone);
  });
});
