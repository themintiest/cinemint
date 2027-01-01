/// <reference types="@vitest/browser-playwright" />
import "../shared/theme/theme.css";

import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cdp, page, server, userEvent } from "vitest/browser";

import type { ScreenplayDocument } from "../core/screenplay";
import { createDocumentFile } from "../features/document-file";
import { createMemoryFileStore } from "../features/document-file/memory-file-store";
import { openSettings } from "../features/settings";
import { inMemorySettingsStore } from "../features/settings/in-memory-settings-store";
import { createTranslations } from "../shared/i18n/i18n";
import { App } from "./app";

const MODIFIER = /Mac/.test(navigator.platform) ? "Meta" : "Control";
const press = (key: string) =>
  userEvent.keyboard(`{${MODIFIER}>}${key}{/${MODIFIER}}`);
const type = (keys: string) => userEvent.keyboard(keys);

const NAME = "Mưa Đêm ở Huế";
const id = (digit: number) => `0b9d7a52-6f0c-4c1e-9a53-3d1f4f6f2a1${digit}`;
const FILE = {
  format: "cinemint",
  schemaVersion: 1,
  id: id(0),
  titlePage: { title: "Mưa", author: "Mint", titleFontSizePt: 12 },
  pageStyle: {
    fontFamily: "No Such Font",
    fontSizePt: 24,
    pageSize: "Letter",
    showSceneNumbers: false,
  },
  elements: [
    {
      id: id(1),
      type: "sceneHeading",
      content: [{ text: "Nội. Huế - đêm" }],
    },
    {
      id: id(2),
      type: "action",
      content: [
        { text: "Mưa\n\nto " },
        { text: "lắm", marks: ["bold", "italic"] },
        { text: ".", marks: ["underline", "strikethrough"] },
      ],
      centered: true,
      pageBreakBefore: true,
    },
  ],
};
const PAGE_TEXT = "Nội. Huế - đêm\nMưa\n\nto lắm.";

let root: Root;
let container: HTMLElement;
let files: Map<string, string>;
let pathToOpen: string;
let title: string;
let canWrite: boolean;
let read: () => Promise<unknown>;

const screenplay = page.getByRole("textbox");
const question = page.getByRole("alertdialog");
const answer = (name: string) =>
  question.getByRole("button", { name, exact: true });
const undoButton = page.getByRole("button", { name: "Undo" });
const text = () =>
  [...document.querySelectorAll(".screenplay-page > *")]
    .map((line) => line.textContent)
    .join("\n");
const saved = (path: string) =>
  JSON.parse(files.get(path) ?? "null") as ScreenplayDocument;

beforeEach(async () => {
  files = new Map([[`${NAME}.scrx`, JSON.stringify(FILE)]]);
  pathToOpen = `${NAME}.scrx`;
  canWrite = true;
  read = () => Promise.resolve();
  const store = createMemoryFileStore(files);
  const documentFile = createDocumentFile({
    fileStore: {
      read: async (path) => {
        await read();
        return store.read(path);
      },
      write: (...args) =>
        canWrite
          ? store.write(...args)
          : Promise.resolve({ status: "failed", reason: "diskFull" }),
    },
    chooseOpenPath: () => Promise.resolve(pathToOpen),
    chooseSavePath: () => Promise.resolve({ path: "Mới.scrx", hash: null }),
    isSameFile: (path, other) => Promise.resolve(path === other),
  });
  const settings = await openSettings(inMemorySettingsStore(), {
    language: "en",
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  root.render(
    <StrictMode>
      <I18nextProvider i18n={createTranslations("en")}>
        <App
          documentFile={documentFile}
          setWindowTitle={(shown) => {
            title = shown;
            return Promise.resolve();
          }}
          settings={settings}
        />
      </I18nextProvider>
    </StrictMode>,
  );
  await expect.element(screenplay).toHaveFocus();
});

afterEach(() => {
  root.unmount();
  container.remove();
});

const openFile = async () => {
  await press("o");
  await expect.poll(text).toBe(PAGE_TEXT);
};

test("an opened screenplay has nothing to undo, counts as saved, and keeps everything through an edit and a save", async () => {
  await type("x{Backspace}");
  await expect.element(undoButton).toHaveAttribute("aria-disabled", "false");
  await openFile();
  await expect.element(screenplay).toHaveFocus();
  await expect.element(undoButton).toHaveAttribute("aria-disabled", "true");
  await expect
    .element(page.getByText("Saved", { exact: true }))
    .toBeInTheDocument();
  await expect.poll(() => title).toBe(`${NAME} - Cinemint`);
  await press("z");
  expect(text()).toBe(PAGE_TEXT);

  // The cursor is at the start.
  await type("A");
  await expect.poll(text).toBe(`A${PAGE_TEXT}`);
  await expect.element(page.getByText("Unsaved changes")).toBeInTheDocument();
  await press("z");
  await expect.poll(text).toBe(PAGE_TEXT);
  await expect
    .element(page.getByText("Saved", { exact: true }))
    .toBeInTheDocument();

  await type("A");
  await press("s");
  await expect
    .poll(() => saved(`${NAME}.scrx`))
    .toEqual({
      ...FILE,
      elements: [
        { ...FILE.elements[0], content: [{ text: "ANội. Huế - đêm" }] },
        FILE.elements[1],
      ],
    });
});

test("the page takes its style from the file, says that a font is missing, and New goes back", async () => {
  const style = () => {
    const line = document.querySelector(".screenplay-page");
    if (!line) throw new Error("the page is missing");
    const { fontSize, width } = getComputedStyle(line);
    return `${fontSize} ${width}`;
  };
  const before = style();
  await openFile();
  await expect.poll(style).toBe("32px 816px");
  const notice = page.getByText(/does not have No Such Font/);
  await expect.element(notice).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Close" }));
  await expect.element(notice).not.toBeInTheDocument();
  await press("n");
  await expect.poll(text).toBe("");
  await expect.poll(style).toBe(before);

  await openFile();
  await expect.element(notice).toBeVisible();
  await type("A");
  await press("s");
  await expect
    .poll(() => saved(`${NAME}.scrx`).pageStyle.fontFamily)
    .toBe("No Such Font");
});

test("another screenplay starts at the top of the page", async () => {
  const main = document.querySelector("main");
  await type("a{Enter}".repeat(45));
  await expect.poll(() => main?.scrollTop).toBeGreaterThan(0);
  await press("n");
  await userEvent.click(answer("Don’t save"));
  await expect.poll(text).toBe("");
  expect(main?.scrollTop).toBe(0);
});

test("New and Open work from the File menu", async () => {
  const choose = async (name: RegExp) => {
    await userEvent.click(page.getByRole("button", { name: "File" }));
    await userEvent.click(page.getByRole("menuitem", { name }));
  };
  await choose(/^Open/);
  await expect.poll(text).toBe(PAGE_TEXT);
  await expect.element(screenplay).toHaveFocus();
  await choose(/^New/);
  await expect.poll(text).toBe("");
  await expect.element(screenplay).toHaveFocus();
  await expect.poll(() => title).toBe("Untitled screenplay - Cinemint");
  expect(page.getByText("Saved", { exact: true }).query()).toBeNull();
  await type("Gió");
  await expect.poll(text).toBe("Gió");
});

test("a file that cannot be opened leaves the page and its undo steps alone", async () => {
  await type("Gió");
  files.set("a.scrx", JSON.stringify({ ...FILE, schemaVersion: 2 }));
  files.set("b.scrx", "{");
  for (const [path, message] of [
    ["a.scrx", /newer version/],
    ["b.scrx", /damaged/],
  ] as const) {
    const content = files.get(path);
    pathToOpen = path;
    await press("o");
    await expect.element(page.getByText(message)).toBeVisible();
    expect(text()).toBe("Gió");
    expect(files.get(path)).toBe(content);
  }
  await userEvent.click(page.getByRole("button", { name: "Close" }));
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await expect.element(screenplay).toHaveFocus();
  await type(" to");
  await expect.poll(text).toBe("Gió to");
  await press("z");
  await expect.element(undoButton).toBeInTheDocument();
  expect("Gió to".startsWith(text())).toBe(true);
});

describe("the question about unsaved changes", () => {
  beforeEach(async () => {
    await type("Mưa rơi{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}");
    await press("n");
    await expect.element(question).toBeVisible();
    await expect.element(answer("Save")).toHaveFocus();
  });

  test.each([
    ["Escape", () => type("{Escape}")],
    ["the Cancel button", () => userEvent.click(answer("Cancel"))],
    [
      "Enter held on Cancel",
      async () => {
        await type("{Tab}");
        await expect.element(answer("Don’t save")).toHaveFocus();
        await type("{Tab}");
        await expect.element(answer("Cancel")).toHaveFocus();
        await type("{Enter>20/}");
      },
    ],
  ])("%s changes nothing, not even the selection", async (_name, cancel) => {
    await cancel();
    await expect.element(question).not.toBeInTheDocument();
    await expect.element(screenplay).toHaveFocus();
    expect(text()).toBe("Mưa rơi");
    // A Scene Heading shows capitals.
    expect(document.getSelection()?.toString().toLowerCase()).toBe("rơi");
    expect(files.size).toBe(1);
    await type("X");
    await expect.poll(text).toBe("Mưa X");
  });

  test("Save writes the text and then starts a new screenplay", async () => {
    await type("{Enter}");
    await expect.poll(text).toBe("");
    await expect.element(screenplay).toHaveFocus();
    expect(saved("Mới.scrx").elements[0]?.content).toEqual([
      { text: "Mưa rơi" },
    ]);
    await type("Gió");
    await expect.poll(text).toBe("Gió");
  });

  test("a save that fails keeps the text on the page", async () => {
    canWrite = false;
    await type("{Enter}");
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(question).not.toBeInTheDocument();
    expect(text()).toBe("Mưa rơi");
    expect(files.has("Mới.scrx")).toBe(false);
  });

  test("a click beside it, and keys, do not answer it or reach the page", async () => {
    await userEvent.click(document.body, { position: { x: 300, y: 300 } });
    (document.activeElement as HTMLElement).blur();
    await type("x{Delete}");
    for (const key of ["n", "o", "s", ",", "z"]) await press(key);
    await expect.element(question).toBeVisible();
    expect(page.getByRole("dialog").query()).toBeNull();
    expect(files.size).toBe(1);
    expect(text()).toBe("Mưa rơi");
  });
});

test("what is typed while a slow drive reads the file is not lost", async () => {
  let finish: (() => void) | undefined;
  read = () => new Promise<void>((resolve) => (finish = resolve));
  await press("o");
  await expect.poll(() => finish).toBeDefined();
  await type("Gió");
  // Settings works meanwhile, and the question does not open over it.
  await press(",");
  await expect.element(page.getByRole("dialog")).toBeVisible();
  finish?.();
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(question.query()).toBeNull();
  await type("{Escape}");
  await expect.element(question).toBeVisible();
  expect(page.getByRole("dialog").query()).toBeNull();
  expect(text()).toBe("Gió");
  await type("{Escape}");
  await expect.element(question).not.toBeInTheDocument();
  expect(text()).toBe("Gió");
  await press(",");
  await expect.element(page.getByRole("dialog")).toBeVisible();
});

test("Enter held in the dialog of the system neither edits the page nor answers the question", async () => {
  await type("Gió");
  await press("o");
  const repeat = () =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Enter",
        keyCode: 13,
        repeat: true,
      }),
    );
  expect(repeat()).toBe(false);
  expect(text()).toBe("Gió");
  await expect.element(answer("Save")).toHaveFocus();
  // Canceled, so the webview does not press the button.
  expect(repeat()).toBe(false);
  await type("{Enter}");
  await expect.poll(text).toBe(PAGE_TEXT);
});

test("keys meant for the page do not answer a question that comes late", async () => {
  let finish: (() => void) | undefined;
  read = () => new Promise<void>((resolve) => (finish = resolve));
  await press("o");
  await expect.poll(() => finish).toBeDefined();
  await type("Gió");
  await new Promise((resolve) => setTimeout(resolve, 600));
  finish?.();
  await expect.element(question).toBeVisible();
  await expect
    .poll(() => question.element().contains(document.activeElement))
    .toBe(true);
  await type(" {Enter}to");
  await expect.element(question).toBeVisible();
  expect(files.size).toBe(1);
  expect(text()).toBe("Gió");
  // The keyboard still reaches the answers.
  await type("{Tab}");
  await expect.element(answer("Save")).toHaveFocus();
});

// Only Chromium lets a test act as an input method.
describe.runIf(server.browser === "chromium")("a word being composed", () => {
  const compose = (word: string) =>
    cdp().send("Input.imeSetComposition", {
      text: word,
      selectionStart: word.length,
      selectionEnd: word.length,
    });
  /** As an input method passes on a key that it does not use. */
  const pressNow = (key: string) =>
    document.querySelector(".screenplay-page")?.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ctrlKey: MODIFIER === "Control",
        metaKey: MODIFIER === "Meta",
        key,
        // Without it, the editor ends the word itself.
        isComposing: true,
      }),
    );

  test.each(["n", "o"])(
    "is kept by Cancel and by Save after %s",
    async (key) => {
      await type("Gió ");
      for (const word of ["H", "Hu", "Huê", "Huế"]) await compose(word);
      pressNow(key);
      await expect.element(question).toBeVisible();
      await type("{Escape}");
      await expect.element(question).not.toBeInTheDocument();
      expect(text()).toBe("Gió Huế");
      await expect.element(screenplay).toHaveFocus();

      await compose("m");
      await compose("mư");
      pressNow(key);
      await userEvent.click(answer("Save"));
      await expect.poll(text).toBe(key === "n" ? "" : PAGE_TEXT);
      expect(saved("Mới.scrx").elements[0]?.content).toEqual([
        { text: "Gió Huếmư" },
      ]);
      // Nothing of the word comes along.
      await type("X");
      await expect.poll(text).toBe(key === "n" ? "X" : `X${PAGE_TEXT}`);
    },
  );

  test("is not cut short when a slow drive answers", async () => {
    let finish: (() => void) | undefined;
    read = () => new Promise<void>((resolve) => (finish = resolve));
    await press("o");
    await expect.poll(() => finish).toBeDefined();
    await compose("Hue");
    const events: string[] = [];
    for (const event of ["blur", "compositionend"]) {
      document
        .querySelector(".screenplay-page")
        ?.addEventListener(event, () => events.push(event));
    }
    finish?.();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(events).toEqual([]);
    expect(question.query()).toBeNull();

    await cdp().send("Input.insertText", { text: "Huế" });
    await expect.element(question).toBeVisible();
    expect(text()).toBe("Huế");
  });

  test("in an empty screenplay counts as text", async () => {
    await compose("Huế");
    pressNow("n");
    await expect.element(question).toBeVisible();
    expect(text()).toBe("Huế");
  });
});
