import { Editor } from "@tiptap/core";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { afterEach, describe, expect, test } from "vitest";

import type { ElementType } from "../../core/element-types";
import type { ScreenplayElement } from "../../core/screenplay";
import type { KeyboardPlatform } from "../../core/shortcuts";
import {
  DEFAULT_TYPE_SHORTCUTS,
  TYPES_WITH_SHORTCUT,
  type TypeShortcuts,
} from "../../core/type-shortcuts";
import { fromEditorDocument, toEditorContent } from "./conversion";
import { editorExtensions } from "./editor-extensions";
import { elementNodes, selectedElementNodes } from "./elements-in-document";
import { typeShortcutKeys } from "./type-shortcuts";
import { stepsToUndo, undo } from "./undo-redo";

const { schema, extensionManager } = new Editor({
  element: null,
  content: toEditorContent([{ id: "1", type: "action", content: [] }]),
  extensions: editorExtensions,
  enableCoreExtensions: false,
  injectCSS: false,
});

// Decomposed, as some input methods write it.
const TEXT = "Tiếng sấm".normalize("NFD");

const element = (
  id: string,
  type: ElementType,
  text = "",
): ScreenplayElement => ({ id, type, content: text ? [{ text }] : [] });
const NEW_ID = expect.stringMatching(/^[\da-f-]{36}$/) as string;

type Place = [element: number, offset: number];

function open(elements: ScreenplayElement[], from: Place, to = from) {
  const doc = schema.nodeFromJSON(toEditorContent(elements));
  const positionOf = ([index, offset]: Place) =>
    (elementNodes(doc)[index]?.position ?? NaN) + 1 + offset;
  return EditorState.create({
    doc,
    selection: TextSelection.create(doc, positionOf(from), positionOf(to)),
    plugins: extensionManager.plugins,
  });
}

/** What the writer has chosen, which can change after the editor starts. */
let typeShortcuts: TypeShortcuts = DEFAULT_TYPE_SHORTCUTS;
const plugins = {
  windows: typeShortcutKeys("windows", () => typeShortcuts),
  macos: typeShortcutKeys("macos", () => typeShortcuts),
};
afterEach(() => {
  typeShortcuts = DEFAULT_TYPE_SHORTCUTS;
});

interface PressOptions {
  platform?: KeyboardPlatform;
  composing?: boolean;
}

function press(
  state: EditorState,
  event: Partial<KeyboardEvent>,
  { platform = "windows", composing = false }: PressOptions = {},
) {
  let next = state;
  const view = {
    state,
    composing,
    editable: true,
    hasFocus: () => true,
    dispatch: (tr: Transaction) => (next = next.apply(tr)),
  } as unknown as EditorView;
  const plugin = plugins[platform];
  const handled = plugin.props.handleKeyDown?.call(
    plugin,
    view,
    event as KeyboardEvent,
  );
  return { handled, state: next, elements: fromEditorDocument(next.doc) };
}

const cursorId = ({ selection }: EditorState) =>
  selectedElementNodes(selection)[0]?.node.attrs.id as unknown;

const shortcuts = TYPES_WITH_SHORTCUT.map((type) => {
  const key = DEFAULT_TYPE_SHORTCUTS[type];
  return { type, key, keyCode: key.toUpperCase().charCodeAt(0) };
});

describe.each(shortcuts)("Ctrl/Cmd+$key", ({ type, key, keyCode }) => {
  const ctrl = { key, keyCode, ctrlKey: true };
  const below = element("2", "dialogue", "b");

  test("changes only the type of an empty line, in one step", () => {
    const start = open([element("1", "action"), below], [0, 0]);
    const { state, elements } = press(start, ctrl);
    expect(elements).toEqual([element("1", type), below]);
    expect(stepsToUndo(state)).toBe(1);
  });

  test.each([0, 3, TEXT.length])(
    "at offset %i adds a line after the text, in one step",
    (offset) => {
      const lines = [element("1", "action", TEXT), below];
      const { state, elements } = press(open(lines, [0, offset]), ctrl);
      expect(elements).toEqual([lines[0], element(NEW_ID, type), below]);
      expect(cursorId(state)).toBe(elements[1]?.id);
      expect(stepsToUndo(state)).toBe(1);

      let undone = state;
      undo(state, (tr) => (undone = state.apply(tr)));
      expect(fromEditorDocument(undone.doc)).toEqual(lines);
    },
  );

  test("adds a line after the last selected one and deletes nothing", () => {
    const lines = [
      element("1", "action", "Mưa."),
      element("2", "dialogue", "Gió."),
      element("3", "shot", "Cửa."),
    ];
    // The selection only touches the third line, so that one does not count.
    const { state, elements } = press(open(lines, [0, 1], [2, 0]), ctrl);
    expect(elements).toEqual([
      lines[0],
      lines[1],
      element(NEW_ID, type),
      lines[2],
    ]);
    expect(state.selection.empty).toBe(true);
    expect(cursorId(state)).toBe(elements[2]?.id);
  });

  test("is not handled while an input method is composing", () => {
    for (const text of ["", "tieng"]) {
      const start = open([element("1", "action", text)], [0, text.length]);
      const { handled, state } = press(start, ctrl, { composing: true });
      expect(handled).toBe(false);
      expect(state).toBe(start);
    }
  });

  test("needs exactly the modifier of the system", () => {
    const start = open([element("1", "action", "Mưa.")], [0, 4]);
    const cmd = { key, keyCode, metaKey: true };
    expect(press(start, cmd, { platform: "macos" }).handled).toBe(true);
    // Caps Lock.
    expect(press(start, { ...ctrl, key: key.toUpperCase() }).handled).toBe(
      true,
    );

    expect(press(start, cmd).handled).toBe(false);
    expect(press(start, ctrl, { platform: "macos" }).handled).toBe(false);
    expect(press(start, { key, keyCode }).handled).toBe(false);
    expect(press(start, { ...ctrl, altKey: true }).handled).toBe(false);
    // With Shift, and with Shift and Caps Lock.
    for (const name of [key.toUpperCase(), key]) {
      const event = { ...ctrl, key: name, shiftKey: true };
      expect(press(start, event).handled).toBe(false);
    }
  });
});

test("a changed key works at once, and the old one does nothing", () => {
  const start = open([element("1", "action")], [0, 0]);
  const old = { key: "g", keyCode: 71, ctrlKey: true };
  const digit = { key: "1", keyCode: 49, ctrlKey: true };
  expect(press(start, digit).handled).toBe(false);

  typeShortcuts = { ...DEFAULT_TYPE_SHORTCUTS, shot: "1" };
  expect(press(start, old).handled).toBe(false);
  expect(press(start, digit).elements).toEqual([element("1", "shot")]);
});

test.each([
  ["French", "&"],
  ["Vietnamese", "ă"],
])("a digit works on a %s keyboard", (_name, key) => {
  typeShortcuts = { ...DEFAULT_TYPE_SHORTCUTS, shot: "1" };
  const start = open([element("1", "action")], [0, 0]);
  const event = { key, keyCode: 49, ctrlKey: true };
  expect(press(start, event).elements).toEqual([element("1", "shot")]);
  // Without Ctrl, it types.
  expect(press(start, { key, keyCode: 49 }).handled).toBe(false);
});
