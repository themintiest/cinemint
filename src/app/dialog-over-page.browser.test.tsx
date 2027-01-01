/// <reference types="@vitest/browser-playwright" />
import "../shared/theme/theme.css";

import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cdp, page, server, userEvent } from "vitest/browser";

import { createDocumentFile } from "../features/document-file";
import { createMemoryFileStore } from "../features/document-file/memory-file-store";
import { openSettings } from "../features/settings";
import { inMemorySettingsStore } from "../features/settings/in-memory-settings-store";
import { createTranslations } from "../shared/i18n/i18n";
import { App } from "./app";
import { turnOffWebviewMenu } from "./webview-menu";

// As in main.tsx. Keys pressed after a right-click would choose from the menu.
turnOffWebviewMenu(window);

const TEXT = "INT. NHÀ\nMưa rơi";
/** A single image can take a second while other programs are busy. */
const SLOW_MACHINE = { timeout: 10_000 };
const MODIFIER = /Mac/.test(navigator.platform) ? "Meta" : "Control";
const SHORTCUT = `{${MODIFIER}>},{/${MODIFIER}}`;

let root: Root;
let container: HTMLElement;

const screenplay = page.getByRole("textbox");
const settingsButton = page.getByRole("button", { name: "Settings" });
const dialog = page.getByRole("dialog");
const closeButton = page.getByRole("button", { name: "Close" });

const pageElement = () => {
  const element = document.querySelector<HTMLElement>(".screenplay-page");
  if (!element) throw new Error("the page is missing");
  return element;
};
/** With one line for each element. */
const text = () =>
  [...pageElement().children].map((line) => line.textContent).join("\n");
const selected = () => document.getSelection()?.toString();
const pixels = async () => {
  const image: unknown = await screenplay.screenshot({
    base64: true,
    save: false,
  });
  if (typeof image !== "string") throw new Error("the image is not a text");
  return image;
};

async function type(value: string) {
  await userEvent.keyboard(value);
}

beforeEach(async () => {
  container = document.createElement("div");
  document.body.append(container);
  const settings = await openSettings(inMemorySettingsStore(), {
    language: "en",
  });
  const documentFile = createDocumentFile({
    // Every save fails, which shows the notice.
    fileStore: {
      ...createMemoryFileStore(new Map()),
      write: () => Promise.resolve({ status: "failed", reason: "diskFull" }),
    },
    chooseSavePath: () => Promise.resolve({ path: "a.scrx", hash: null }),
    isSameFile: () => Promise.resolve(false),
  });
  root = createRoot(container);
  root.render(
    <StrictMode>
      <I18nextProvider i18n={createTranslations("en")}>
        <App
          documentFile={documentFile}
          setWindowTitle={() => Promise.resolve()}
          settings={settings}
        />
      </I18nextProvider>
    </StrictMode>,
  );
  await expect.element(screenplay).toHaveFocus();
  await type("INT. NHÀ{Enter}Mưa rơi");
  await expect.poll(text).toBe(TEXT);
});

afterEach(() => {
  root.unmount();
  container.remove();
});

/** Puts the focus on the body, which a dialog can also lose it to. */
function blurDialog() {
  (document.activeElement as HTMLElement).blur();
}

/** Selects the last three letters, and gives what the page then looks like. */
async function selectLetters() {
  const before = await pixels();
  await type("{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}");
  expect(selected()).toBe("rơi");
  const after = await pixels();
  expect(after).not.toBe(before);
  return after;
}

/** Close is the last button of the dialog, so Shift+Tab reaches it first. */
async function pressOnClose(keys: string) {
  await type("{Shift>}{Tab}{/Shift}");
  await expect.element(closeButton).toHaveFocus();
  await type(keys);
}

const WAYS_TO_OPEN: [string, () => Promise<unknown>][] = [
  ["a click", () => userEvent.click(settingsButton)],
  ["the shortcut", () => type(SHORTCUT)],
];

const WAYS_TO_CLOSE: [string, () => Promise<unknown>][] = [
  ["Escape", () => type("{Escape}")],
  ["a click on Close", () => userEvent.click(closeButton)],
  ["Enter on Close", () => pressOnClose("{Enter}")],
  ["Enter held on Close", () => pressOnClose("{Enter>20/}")],
  [
    "a click beside it",
    () => userEvent.click(document.body, { position: { x: 300, y: 300 } }),
  ],
];

describe.each(WAYS_TO_OPEN)("Settings opened by %s", (_open, open) => {
  test.each(WAYS_TO_CLOSE)("and closed by %s", async (_close, close) => {
    const look = await selectLetters();
    await open();
    await expect.element(dialog).toBeVisible();
    await expect
      .poll(() => dialog.element().contains(document.activeElement))
      .toBe(true);
    expect(text()).toBe(TEXT);

    await close();
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(screenplay).toHaveFocus();
    expect(text()).toBe(TEXT);
    expect(selected()).toBe("rơi");
    await expect.poll(pixels, SLOW_MACHINE).toBe(look);

    // The editor has the same selection as the webview, and can be edited.
    await type("X");
    await expect.poll(text).toBe("INT. NHÀ\nMưa X");
    await type(`{${MODIFIER}>}z{/${MODIFIER}}`);
    await expect.poll(text).toBe(TEXT);
  });
});

test.each(["Enter", "the shortcut"])(
  "Settings opened from another button with %s",
  async (key) => {
    await selectLetters();
    const button =
      key === "Enter"
        ? settingsButton
        : page.getByRole("button", { name: "Undo" });
    (button.element() as HTMLElement).focus();
    const look = await pixels();
    await type(key === "Enter" ? "{Enter}" : SHORTCUT);
    await expect.element(dialog).toBeVisible();

    await type("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(button).toHaveFocus();
    expect(text()).toBe(TEXT);
    expect(selected()).toBe("rơi");
    await expect.poll(pixels, SLOW_MACHINE).toBe(look);
  },
);

test("keys and edits do not reach the page while Settings is open", async () => {
  await selectLetters();
  await type(SHORTCUT);
  await expect.element(dialog).toBeVisible();
  // Backspace outside a text field makes WebKit on Windows go back a page, which
  // ends the test. The app has no page to go back to.
  const backspace = server.browser === "webkit" ? "" : "{Backspace}";
  const keys = `x${backspace}{Delete}{${MODIFIER}>}ztv{/${MODIFIER}}`;
  await type(keys);
  blurDialog();
  await type(keys);
  // This leaves the dialog open.
  await userEvent.click(document.body, {
    button: "right",
    position: { x: 300, y: 300 },
  });
  await type(keys);
  for (const event of ["paste", "cut", "drop", "beforeinput"]) {
    const data = new DataTransfer();
    data.setData("text/plain", "pasted");
    const init = { bubbles: true, cancelable: true, clipboardData: data };
    const edit =
      event === "beforeinput"
        ? new InputEvent(event, {
            ...init,
            inputType: "insertText",
            data: "pasted",
          })
        : new ClipboardEvent(event, init);
    pageElement().lastElementChild?.dispatchEvent(edit);
  }
  await expect.element(dialog).toBeVisible();
  expect(text()).toBe(TEXT);

  await type("{Escape}");
  await expect.element(screenplay).toHaveFocus();
  expect(text()).toBe(TEXT);
  expect(selected()).toBe("rơi");
});

test("the selection cannot be changed while Settings is open", async () => {
  await selectLetters();
  await type(SHORTCUT);
  await expect.element(dialog).toBeVisible();
  await type("{Tab}{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}");
  blurDialog();
  await type("{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}");
  // What an engine could do with these keys by itself.
  document.getSelection()?.selectAllChildren(pageElement());
  await new Promise((resolve) => setTimeout(resolve, 50));

  await type("{Escape}");
  await expect.element(screenplay).toHaveFocus();
  expect(selected()).toBe("rơi");
  await type("X");
  await expect.poll(text).toBe("INT. NHÀ\nMưa X");
});

test("the toolbar behind Settings cannot change the page", async () => {
  await selectLetters();
  await type(SHORTCUT);
  await expect.element(dialog).toBeVisible();
  await userEvent.click(document.body, {
    button: "right",
    position: { x: 300, y: 300 },
  });
  expect(dialog.element().contains(document.activeElement)).toBe(true);
  blurDialog();
  const undo = [...document.querySelectorAll("button")].find(
    (button) => button.getAttribute("aria-label") === "Undo",
  );
  undo?.click();
  undo?.focus();
  await type("{Enter}");
  expect(text()).toBe(TEXT);
});

test("a right-click on Settings does not change where the focus returns", async () => {
  await selectLetters();
  await userEvent.click(settingsButton, { button: "right" });
  await expect.element(screenplay).toHaveFocus();
  const undo = page.getByRole("button", { name: "Undo" });
  (undo.element() as HTMLElement).focus();
  await type(SHORTCUT);
  await expect.element(dialog).toBeVisible();
  await type("{Escape}");
  await expect.element(undo).toHaveFocus();
  expect(text()).toBe(TEXT);
});

// Only Chromium lets a test act as an input method.
test.runIf(server.browser === "chromium")(
  "a click on Settings keeps the word that is being composed",
  async () => {
    await type(" ");
    const changes: string[] = [];
    for (const event of ["compositionend", "focusout"]) {
      pageElement().addEventListener(event, () =>
        changes.push(`${event}: ${text().split("\n")[1]}`),
      );
    }
    for (const word of ["V", "Vi", "Viê", "Việ"]) {
      await cdp().send("Input.imeSetComposition", {
        text: word,
        selectionStart: word.length,
        selectionEnd: word.length,
      });
    }
    expect(text()).toBe(`${TEXT} Việ`);

    await userEvent.click(settingsButton);
    await expect.element(dialog).toBeVisible();
    expect(text()).toBe(`${TEXT} Việ`);
    expect(changes[0]).toBe("compositionend: Mưa rơi Việ");

    await type("{Escape}");
    await expect.element(screenplay).toHaveFocus();
    await type("t");
    await expect.poll(text).toBe(`${TEXT} Việt`);
  },
);

test.each([
  ["Save in the File menu", "File", "{Enter}", "{Enter>20/}"],
  ["a type in the type menu", "Line type: Action", "{Enter}", "{Enter>20/}"],
])(
  "Enter held on %s does not reach the page",
  async (_name, name, open, hold) => {
    await selectLetters();
    const button = page.getByRole("button", { name, exact: true });
    (button.element() as HTMLElement).focus();
    await type(open);
    await expect.element(page.getByRole("menu")).toBeVisible();
    await expect
      .poll(() => document.activeElement?.getAttribute("role"))
      .toMatch(/^menuitem/);
    await type(hold);
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await expect.element(screenplay).toHaveFocus();
    expect(text()).toBe(TEXT);
    // The type menu made the line a Scene Heading, which shows capitals.
    expect(selected()?.toLowerCase()).toBe("rơi");
  },
);

test("Enter held on Close of a failed save does not reach the page", async () => {
  await selectLetters();
  await type(`{${MODIFIER}>}s{/${MODIFIER}}`);
  await expect.element(page.getByRole("alert")).toBeVisible();
  (closeButton.element() as HTMLElement).focus();
  await type("{Enter>20/}");
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await expect.element(screenplay).toHaveFocus();
  expect(text()).toBe(TEXT);
  expect(selected()).toBe("rơi");
});

// An input method can end its word because Ctrl or Cmd is pressed.
test.runIf(server.browser === "chromium")(
  "the shortcut right after a composed word keeps the whole word",
  async () => {
    await type(" ");
    await cdp().send("Input.imeSetComposition", {
      text: "Viê",
      selectionStart: 3,
      selectionEnd: 3,
    });
    let wasEditable = false;
    pageElement().addEventListener(
      "compositionend",
      () => {
        // The editor takes up to 20 ms to read the word.
        setTimeout(() => {
          wasEditable = pageElement().isContentEditable;
        }, 30);
        pageElement().dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            ctrlKey: MODIFIER === "Control",
            key: ",",
            metaKey: MODIFIER === "Meta",
          }),
        );
      },
      { once: true },
    );
    await cdp().send("Input.insertText", { text: "Việt" });
    await expect.element(dialog).toBeVisible();
    expect(wasEditable).toBe(true);
    await type("{Escape}");
    await expect.element(screenplay).toHaveFocus();
    await type("X");
    await expect.poll(text).toBe(`${TEXT} ViệtX`);
  },
);
