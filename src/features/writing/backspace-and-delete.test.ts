import { Editor } from "@tiptap/core";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { afterEach, describe, expect, test, vi } from "vitest";

import { ELEMENT_TYPES, type ElementType } from "../../core/element-types";
import type { ScreenplayElement } from "../../core/screenplay";
import {
  baseKeys,
  ignoreKeyOfComposition,
  pressBackspace,
  pressDelete,
} from "./backspace-and-delete";
import { fromEditorDocument, toEditorContent } from "./conversion";
import { editorExtensions } from "./editor-extensions";
import { elementNodes } from "./elements-in-document";
import { separateSelection } from "./own-step";
import { stepsToUndo, undo } from "./undo-redo";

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

/** The editor without a window. */
class Page {
  state: EditorState;
  composing = false;

  constructor(elements: ScreenplayElement[], from: Place, to = from) {
    const doc = schema.nodeFromJSON(toEditorContent(elements));
    const [anchor, head] = [from, to].map(([index, offset]) => {
      const found = elementNodes(doc)[index];
      if (!found) throw new Error(`no element ${index}`);
      return found.position + 1 + offset;
    }) as [number, number];
    this.state = EditorState.create({
      doc,
      selection: TextSelection.create(doc, anchor, head),
      plugins: extensionManager.plugins,
    });
  }

  dispatch = (tr: Transaction) => {
    const composition = { id: undefined, isStarting: false };
    this.state = this.state.apply(
      separateSelection(this.state, tr, composition),
    );
  };

  get view() {
    const { state, composing, dispatch } = this;
    return { state, composing, dispatch } as unknown as EditorView;
  }

  /** Presses a key. Returns whether the editor handled it. */
  press(key: string, { repeat = false } = {}) {
    const event = { key, repeat } as KeyboardEvent;
    return this.state.plugins.some((plugin) =>
      plugin.props.handleKeyDown?.call(plugin, this.view, event),
    );
  }

  /** Backspace, which the webview itself handles inside a text. */
  backspace(options?: { repeat: boolean }) {
    if (this.press("Backspace", options)) return;
    const { from } = this.state.selection;
    this.dispatch(this.state.tr.delete(from - 1, from));
  }

  type(text: string) {
    this.dispatch(this.state.tr.insertText(text));
  }

  get elements() {
    return fromEditorDocument(this.state.doc);
  }

  get cursor() {
    const { empty, $head } = this.state.selection;
    return [empty, $head.parent.attrs.id as string, $head.parentOffset];
  }
}

describe.each(ELEMENT_TYPES)("joining %s", (type) => {
  // Each pair of keys does the same from the two sides of the line break.
  const join = (above: ScreenplayElement, below: ScreenplayElement) => {
    const length = above.content[0]?.text.length ?? 0;
    const pages = [
      new Page([above, below], [1, 0]),
      new Page([above, below], [0, length]),
    ] as const;
    expect(pages[0].press("Backspace")).toBe(true);
    expect(pages[1].press("Delete")).toBe(true);
    expect(pages[0].elements).toEqual(pages[1].elements);
    for (const page of pages) {
      expect(page.cursor).toEqual([true, page.elements[0]?.id, length]);
      expect(stepsToUndo(page.state)).toBe(1);
      undo(page.state, page.dispatch);
      expect(page.elements).toEqual([above, below]);
    }
    const joined = new Page([above, below], [0, length]);
    joined.press("Delete");
    return joined.elements;
  };

  test("with a line that has text keeps the earlier ID and type", () => {
    expect(
      join(element("1", type, "Mưa. "), element("2", "shot", "Gió.")),
    ).toEqual([element("1", type, "Mưa. Gió.")]);
  });

  test("with an empty line keeps the ID and type of the text", () => {
    const line = element("1", type, "Tiếng sấm".normalize("NFD"));
    expect(join(line, element("2", "shot"))).toEqual([line]);
    expect(join(element("2", "shot"), line)).toEqual([line]);
  });
});

test("removing an empty line above a Scene Heading keeps the scene", () => {
  const heading = element("2", "sceneHeading", "nội. bếp - đêm");
  const scene = [element("1", "action"), heading];
  const fromBelow = new Page(scene, [1, 0]);
  fromBelow.press("Backspace");
  expect(fromBelow.elements).toEqual([heading]);
  const fromAbove = new Page(scene, [0, 0]);
  fromAbove.press("Delete");
  expect(fromAbove.elements).toEqual([heading]);
});

test("the values and formatting of both lines follow the survivor", () => {
  const page = new Page(
    [
      element("1", "shot", "", { pageBreakBefore: true }),
      {
        id: "2",
        type: "action",
        content: [{ text: "a", marks: ["bold"] }, { text: "b" }],
        centered: true,
      },
    ],
    [1, 0],
  );
  page.press("Backspace");
  expect(page.elements).toEqual([
    {
      id: "2",
      type: "action",
      content: [{ text: "a", marks: ["bold"] }, { text: "b" }],
      centered: true,
      pageBreakBefore: true,
    },
  ]);
});

test("at the edges of the screenplay and inside a text nothing is joined", () => {
  const lines = [element("1", "action", "ab"), element("2", "shot", "cd")];
  for (const [key, place, handled] of [
    ["Backspace", [0, 0], true],
    ["Delete", [1, 2], true],
    ["Backspace", [1, 1], false],
    ["Delete", [0, 1], false],
  ] as const) {
    const page = new Page(lines, [...place]);
    expect(page.press(key)).toBe(handled);
    expect(page.elements).toEqual(lines);
    expect(stepsToUndo(page.state)).toBe(0);
  }
});

// Ctrl+H is a Backspace only on macOS, so the keymap of that system is loaded.
test("on macOS, a held Ctrl+H stops at an empty Dialogue line", async () => {
  vi.resetModules();
  vi.doMock(import("@tiptap/pm/commands"), async (load) => {
    const commands = await load();
    return { ...commands, baseKeymap: commands.macBaseKeymap };
  });
  try {
    const mac = await import("./backspace-and-delete");
    expect(mac.baseKeys["Ctrl-h"]).toBe(mac.pressBackspace);
    const { view } = new Page([element("1", "dialogue")], [0, 0]);
    const plugin = mac.stopHeldBackspace();
    const press = (repeat: boolean) =>
      plugin.props.handleKeyDown?.call(plugin, view, {
        key: "h",
        ctrlKey: true,
        repeat,
      } as KeyboardEvent);
    expect(press(true)).toBe(true);
    expect(press(false)).toBe(false);
  } finally {
    vi.doUnmock("@tiptap/pm/commands");
    vi.resetModules();
  }
});

test("Backspace and Delete with other keys do the same", () => {
  expect(baseKeys["Mod-Backspace"]).toBe(pressBackspace);
  expect(baseKeys["Shift-Backspace"]).toBe(pressBackspace);
  expect(baseKeys["Mod-Delete"]).toBe(pressDelete);
});

describe("an empty Dialogue line", () => {
  const scene = [element("1", "character", "lan"), element("2", "dialogue")];

  test("becomes an Action, and one undo reverses it", () => {
    const page = new Page(scene, [1, 0]);
    page.backspace();
    expect(page.elements).toEqual([scene[0], element("2", "action")]);
    expect(stepsToUndo(page.state)).toBe(1);
    undo(page.state, page.dispatch);
    expect(page.elements).toEqual(scene);
  });

  test("does so also as the first line, and only then joins", () => {
    const first = new Page([element("1", "dialogue")], [0, 0]);
    first.backspace();
    expect(first.elements).toEqual([element("1", "action")]);

    const page = new Page(scene, [1, 0]);
    page.backspace();
    page.backspace();
    expect(page.elements).toEqual([scene[0]]);
  });

  test.each(["a", "ế", "\u202f"])(
    "is not converted by the Backspace that deletes %j",
    (letter) => {
      const page = new Page([element("1", "dialogue", letter)], [0, 1]);
      page.backspace();
      expect(page.elements).toEqual([element("1", "dialogue")]);
      // The key is still down.
      page.backspace({ repeat: true });
      expect(page.elements).toEqual([element("1", "dialogue")]);
      page.backspace();
      expect(page.elements).toEqual([element("1", "action")]);
    },
  );

  test("held down from there, Backspace changes the type and stops", () => {
    const page = new Page(scene, [1, 0]);
    page.backspace();
    for (let count = 0; count < 5; count += 1) page.backspace({ repeat: true });
    expect(page.elements).toEqual([scene[0], element("2", "action")]);
    page.backspace();
    expect(page.elements).toEqual([scene[0]]);
    // The next press can be held again.
    page.backspace({ repeat: true });
    expect(page.elements).toEqual([element("1", "character", "la")]);
  });

  test("other empty lines do not change their type", () => {
    for (const type of ELEMENT_TYPES) {
      if (type === "dialogue") continue;
      const page = new Page([element("1", type)], [0, 0]);
      page.backspace();
      expect(page.elements).toEqual([element("1", type)]);
    }
  });
});

test.each([
  ["a", "a", "á"],
  ["oo", "o", "ô"],
  ["tieng", "ieng", "iếng"],
  ["Đi đau", "au", "âu"],
])(
  "an input method that sends Backspace corrects %j on a Dialogue line",
  (typed, removed, added) => {
    const page = new Page([element("1", "dialogue")], [0, 0]);
    page.type(typed);
    page.type("\u202f");
    for (let count = 0; count < removed.length + 1; count += 1) {
      page.backspace();
    }
    page.type(added);
    const text = typed.slice(0, typed.length - removed.length) + added;
    expect(page.elements).toEqual([element("1", "dialogue", text)]);
  },
);

test("neither key is handled while an input method is composing", () => {
  const scene = [element("1", "dialogue"), element("2", "dialogue")];
  for (const key of ["Backspace", "Delete"]) {
    for (const repeat of [false, true]) {
      for (const to of [0, 1]) {
        const page = new Page(scene, [0, 0], [to, 0]);
        page.composing = true;
        expect(page.press(key, { repeat })).toBe(false);
        expect(page.elements).toEqual(scene);
      }
    }
  }
});

describe("the key that ended a composition", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The editor has this plugin only on macOS. */
  const openOnMac = (scene: ScreenplayElement[], place: Place) => {
    const page = new Page(scene, place);
    page.state = page.state.reconfigure({
      plugins: [ignoreKeyOfComposition(), ...extensionManager.plugins],
    });
    return page;
  };

  const endComposition = (page: Page, data = "") => {
    for (const plugin of page.state.plugins) {
      plugin.props.handleDOMEvents?.compositionend?.call(plugin, page.view, {
        data,
      } as CompositionEvent);
    }
  };

  test.each([
    ["an empty Dialogue", "Backspace", element("2", "dialogue"), 0],
    ["another empty line", "Backspace", element("2", "shot"), 0],
    ["the end of a line", "Delete", element("2", "shot", "a"), 1],
  ])("does not change %s", (_name, key, line, offset) => {
    vi.useFakeTimers();
    const scene = [
      element("1", "character", "lan"),
      line,
      element("3", "shot"),
    ];
    const page = openOnMac(scene, [1, offset]);
    endComposition(page);
    vi.advanceTimersByTime(10);
    expect(page.press(key)).toBe(true);
    expect(page.elements).toEqual(scene);
    // The next press is the writer's own.
    vi.advanceTimersByTime(300);
    expect(page.press(key)).toBe(true);
    expect(page.elements).not.toEqual(scene);
  });

  test("still deletes letters", () => {
    vi.useFakeTimers();
    const page = openOnMac([element("1", "dialogue", "ab")], [0, 2]);
    endComposition(page);
    expect(page.press("Backspace")).toBe(false);
  });

  test("joins lines when the composed word stays", () => {
    vi.useFakeTimers();
    const scene = [element("1", "action", "tô"), element("2", "shot", "b")];
    const page = openOnMac(scene, [0, 2]);
    endComposition(page, "tô");
    page.press("Delete");
    expect(page.elements).toEqual([element("1", "action", "tôb")]);
  });
});

describe("a selection over several lines", () => {
  const values = { pageBreakBefore: true };
  const scene = [
    element("1", "action", "một", values),
    element("2", "dialogue", "hai"),
    element("3", "sceneHeading", "bốn"),
  ];
  const ways: [name: string, act: (page: Page) => void, typed: string][] = [
    ["Backspace", (page) => page.press("Backspace"), ""],
    ["Delete", (page) => page.press("Delete"), ""],
    [
      "cut or the webview",
      (page) => page.dispatch(page.state.tr.deleteSelection()),
      "",
    ],
    [
      "typing",
      (page) => {
        const { from, to } = page.state.selection;
        page.state.plugins.some((plugin) =>
          plugin.props.handleTextInput?.call(
            plugin,
            page.view,
            from,
            to,
            "x",
            () => page.state.tr,
          ),
        );
      },
      "x",
    ],
    [
      "the emoji panel",
      (page) => {
        const event = {
          inputType: "insertText",
          data: "🙂",
          preventDefault: () => undefined,
        } as unknown as InputEvent;
        page.state.plugins.some((plugin) =>
          plugin.props.handleDOMEvents?.beforeinput?.call(
            plugin,
            page.view,
            event,
          ),
        );
      },
      "🙂",
    ],
  ];

  describe.each(ways)("deleted by %s", (_name, act, typed) => {
    test.each<[name: string, from: Place, to: Place, left: ScreenplayElement]>([
      [
        "text on both sides",
        [0, 1],
        [2, 1],
        element("1", "action", `m${typed}ốn`, values),
      ],
      [
        "text only in the last",
        [0, 0],
        [2, 1],
        element("3", "sceneHeading", `${typed}ốn`, values),
      ],
      [
        "whole lines above",
        [0, 0],
        [2, 0],
        element("3", "sceneHeading", `${typed}bốn`, values),
      ],
      [
        "text only in the first",
        [0, 1],
        [2, 3],
        element("1", "action", `m${typed}`, values),
      ],
      ["everything", [0, 0], [2, 3], element("1", "action", typed, values)],
    ])("%s", (_case, from, to, left) => {
      for (const [anchor, head] of [
        [from, to],
        [to, from],
      ] as const) {
        const page = new Page(scene, anchor, head);
        act(page);
        expect(page.elements).toEqual([left]);
        expect(page.cursor).toEqual([true, left.id, from[1] + typed.length]);
        expect(stepsToUndo(page.state)).toBe(1);
        undo(page.state, page.dispatch);
        expect(page.elements).toEqual(scene);
      }
    });
  });
});

describe("an input method that deletes the selection itself", () => {
  const values = { pageBreakBefore: true };
  const scene = [
    element("1", "sceneHeading", "nội bếp", values),
    element("2", "dialogue", "hai ba"),
  ];

  /** Deletes between two places, which can be more than what is selected. */
  const remove = (page: Page, from: Place, to: Place) => {
    const positionOf = ([index, offset]: Place) =>
      (elementNodes(page.state.doc)[index]?.position ?? 0) + 1 + offset;
    const event = {
      inputType: "deleteContentBackward",
      data: null,
      preventDefault: () => undefined,
      getTargetRanges: () => [
        {
          startContainer: null,
          startOffset: positionOf(from),
          endContainer: null,
          endOffset: positionOf(to),
        },
      ],
    } as unknown as InputEvent;
    const view = {
      ...page.view,
      posAtDOM: (_node: unknown, offset: number) => offset,
    } as unknown as EditorView;
    return page.state.plugins.some((plugin) =>
      plugin.props.handleDOMEvents?.beforeinput?.call(plugin, view, event),
    );
  };

  test.each<[name: string, from: Place, to: Place, text: string]>([
    ["only the selection", [0, 5], [1, 2], "nội bi ba"],
    ["the word before it too", [0, 4], [1, 2], "nội i ba"],
    ["the words around it too", [0, 4], [1, 3], "nội  ba"],
  ])("keeps the scene: %s", (_name, from, to, text) => {
    const page = new Page(scene, [0, 5], [1, 2]);
    expect(remove(page, from, to)).toBe(true);
    expect(page.elements).toEqual([element("1", "sceneHeading", text, values)]);
    expect(page.cursor).toEqual([true, "1", from[1]]);
    undo(page.state, page.dispatch);
    expect(page.elements).toEqual(scene);
  });

  test("keeps the scene also when its only word is written again", () => {
    const short = [element("1", "sceneHeading", "bếp"), ...scene.slice(1)];
    const page = new Page(short, [0, 1], [1, 2]);
    remove(page, [0, 0], [1, 2]);
    expect(page.elements).toEqual([element("1", "sceneHeading", "i ba")]);
  });

  test("leaves a selection in one line to the webview", () => {
    const page = new Page(scene, [0, 1], [0, 3]);
    expect(remove(page, [0, 0], [0, 3])).toBe(false);
  });
});
