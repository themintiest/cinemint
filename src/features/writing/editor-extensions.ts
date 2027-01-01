import { Extension, type Extensions, Mark, Node } from "@tiptap/core";
import { keymap } from "@tiptap/pm/keymap";
import {
  type Command,
  Plugin,
  Selection,
  TextSelection,
} from "@tiptap/pm/state";

import { type ElementType, isElementType } from "../../core/element-types";
import type { Mark as MarkName } from "../../core/screenplay";
import { KEYBOARD_PLATFORM } from "../../shared/keyboard";
import {
  baseKeys,
  ignoreKeyOfComposition,
  stopHeldBackspace,
} from "./backspace-and-delete";
import { ELEMENT_NODE } from "./elements-in-document";
import { pressEnter, pressShiftEnter, pressTab } from "./enter-and-tab";
import { pastePlainText } from "./paste-plain-text";
import { changeOverLines, typeOverLines } from "./type-over-lines";
import { typeShortcutKeys } from "./type-shortcuts";
import { undoRedo } from "./undo-redo";
import { uniqueElementIds } from "./unique-element-ids";

const Document = Node.create({
  name: "doc",
  topNode: true,
  content: `${ELEMENT_NODE}+`,
});

const Text = Node.create({ name: "text", group: "inline" });

/** One node for all nine types, so that changing the type keeps the node. */
const Element = Node.create({
  name: ELEMENT_NODE,
  content: "text*",
  // Line breaks inside an element are "\n" in its text.
  whitespace: "pre",
  // Ctrl+click would select the whole line, and typing would replace it.
  selectable: false,

  addAttributes() {
    return {
      // Not in the HTML, so a pasted copy never brings the ID of its original.
      id: { default: null, rendered: false },
      elementType: {
        default: "sceneHeading",
        parseHTML: (dom) => {
          const type = dom.getAttribute("data-element-type");
          return isElementType(type) ? type : "action";
        },
        renderHTML: (attributes) => ({
          "data-element-type": attributes.elementType as ElementType,
        }),
      },
      centered: { default: false, rendered: false },
      pageBreakBefore: { default: false, rendered: false },
    };
  },
  parseHTML: () => [{ tag: "div[data-element-type]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", HTMLAttributes, 0],
});

/** Marks without commands or keys: milestone 1 only keeps formatting. */
function createMark(name: MarkName, tag: string) {
  return Mark.create({
    name,
    parseHTML: () => [{ tag }],
    renderHTML: () => [tag, 0],
  });
}

// ProseMirror's own version also selects the document around the elements, so
// deleting everything would replace the first element instead of emptying it.
export const selectAllText: Command = ({ doc, tr }, dispatch) => {
  const start = Selection.atStart(doc);
  const end = Selection.atEnd(doc);
  dispatch?.(tr.setSelection(TextSelection.create(doc, start.from, end.to)));
  return true;
};

const Editing = Extension.create({
  name: "editing",
  addProseMirrorPlugins: () => [
    uniqueElementIds(),
    pastePlainText(),
    ...(KEYBOARD_PLATFORM === "macos" ? [ignoreKeyOfComposition()] : []),
    stopHeldBackspace(),
    new Plugin({
      props: {
        handleTextInput: typeOverLines,
        handleDOMEvents: { beforeinput: changeOverLines },
      },
    }),
    typeShortcutKeys(KEYBOARD_PLATFORM),
    keymap({
      ...baseKeys,
      Enter: pressEnter,
      "Shift-Enter": pressShiftEnter,
      Tab: pressTab,
      "Mod-a": selectAllText,
    }),
    new Plugin({
      props: {
        handleDOMEvents: {
          // The webview has its own formatting, such as Ctrl+U.
          beforeinput(_view, event) {
            if (!event.inputType.startsWith("format")) return false;
            event.preventDefault();
            return true;
          },
        },
      },
    }),
  ],
});

export const editorExtensions: Extensions = [
  ...undoRedo,
  Document,
  Text,
  Element,
  createMark("bold", "strong"),
  createMark("italic", "em"),
  createMark("underline", "u"),
  createMark("strikethrough", "s"),
  Editing,
];
