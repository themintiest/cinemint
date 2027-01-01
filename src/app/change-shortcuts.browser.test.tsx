import "../shared/theme/theme.css";

import { createRoot, type Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";

import { createDocumentFile } from "../features/document-file";
import { createMemoryFileStore } from "../features/document-file/memory-file-store";
import { openSettings, type SettingsService } from "../features/settings";
import { inMemorySettingsStore } from "../features/settings/in-memory-settings-store";
import { createTranslations } from "../shared/i18n/i18n";
import { App } from "./app";

const IS_MAC = /Mac/.test(navigator.platform);
const MODIFIER = IS_MAC ? "Meta" : "Control";
/** As Settings and the menus write it. */
const shown = (key: string) => (IS_MAC ? `⌘${key}` : `Ctrl+${key}`);

let root: Root;
let container: HTMLElement;
let settings: SettingsService;
let store: ReturnType<typeof inMemorySettingsStore>;

const screenplay = page.getByRole("textbox");
const dialog = page.getByRole("dialog");
const message = dialog.getByRole("status").last();
const change = (type: string) =>
  dialog.getByRole("button", { name: new RegExp(`^${type}:`) });
/** Waits until an element contains a text. */
const expectText = (locator: Locator, text: string) =>
  expect.poll(() => locator.element().textContent).toContain(text);
const lines = () =>
  [...document.querySelectorAll(".screenplay-page > div")].map(
    (line) => `${line.getAttribute("data-element-type")}: ${line.textContent}`,
  );

const type = (keys: string) => userEvent.keyboard(keys);
const press = (key: string) => type(`{${MODIFIER}>}${key}{/${MODIFIER}}`);

async function openDialog() {
  await press(",");
  await expect.element(dialog).toBeVisible();
}
async function closeDialog() {
  await type("{Escape}");
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(screenplay).toHaveFocus();
}
async function choose(name: string, key: string) {
  await userEvent.click(change(name));
  await press(key);
}

beforeEach(async () => {
  container = document.createElement("div");
  document.body.append(container);
  store = inMemorySettingsStore();
  settings = await openSettings(
    { read: () => store.read(), write: (content) => store.write(content) },
    { language: "en" },
  );
  const documentFile = createDocumentFile({
    fileStore: createMemoryFileStore(new Map()),
    chooseSavePath: () => Promise.resolve(null),
    isSameFile: () => Promise.resolve(false),
  });
  root = createRoot(container);
  root.render(
    <I18nextProvider i18n={createTranslations("en")}>
      <App
        documentFile={documentFile}
        setWindowTitle={() => Promise.resolve()}
        settings={settings}
      />
    </I18nextProvider>,
  );
  await expect.element(screenplay).toHaveFocus();
  await type("Mưa");
  await expect.poll(lines).toEqual(["sceneHeading: Mưa"]);
});

afterEach(async () => {
  root.unmount();
  container.remove();
  await page.viewport(1200, 800);
});

test("a digit chosen for a type works at once, in the same editor", async () => {
  const editor = screenplay.element();
  await type("{ArrowLeft}");
  await openDialog();
  await choose("Shot", "1");
  await expect.element(change("Shot")).toHaveTextContent(shown("1"));
  await expect.element(message).toBeEmptyDOMElement();
  await closeDialog();
  expect(screenplay.element()).toBe(editor);

  // The cursor did not move, and the steps from before can be undone.
  await type("x");
  await expect.poll(lines).toEqual(["sceneHeading: Mưxa"]);
  await press("g");
  await press("1");
  await expect.poll(lines).toEqual(["sceneHeading: Mưxa", "shot: "]);
  for (let step = 0; step < 3; step++) await press("z");
  await expect.poll(lines).toEqual(["sceneHeading: "]);

  await userEvent.click(page.getByRole("button", { name: /^Line type/ }));
  const item = page.getByRole("menuitemradio", { name: /^Shot/ });
  await expectText(item, shown("1"));
});

test.each([
  ["s", "S is already the shortcut for Save"],
  ["l", "L is already the shortcut for Subheader"],
  ["o", "O is reserved for a fixed shortcut of Cinemint"],
  ["c", "C is a shortcut of your system"],
  [",", "with one letter or digit"],
  ["{Shift>}j{/Shift}", "with one letter or digit"],
])(
  "%s is refused with the reason, and another key can follow",
  async (key, reason) => {
    await openDialog();
    await choose("Shot", key);
    await expectText(message, reason);
    expect(settings.getState().settings.typeShortcuts.shot).toBe("g");

    await press("j");
    await expect.element(change("Shot")).toHaveTextContent(shown("J"));
    await closeDialog();
    expect(lines()).toEqual(["sceneHeading: Mưa"]);
  },
);

test("two types swap their keys through a third one", async () => {
  await openDialog();
  await choose("Scene Heading", "9");
  await choose("Subheader", "e");
  await choose("Scene Heading", "l");
  await expect.element(change("Scene Heading")).toHaveTextContent(shown("L"));
  await closeDialog();
  await press("e");
  await expect.poll(lines).toEqual(["sceneHeading: Mưa", "subheader: "]);
  await press("l");
  await expect.poll(lines).toEqual(["sceneHeading: Mưa", "sceneHeading: "]);
});

test("one button restores the defaults", async () => {
  await openDialog();
  await choose("Shot", "1");
  await choose("Special", "2");
  await userEvent.click(
    dialog.getByRole("button", { name: "Restore default shortcuts" }),
  );
  await expect.element(change("Shot")).toHaveTextContent(shown("G"));
  await expect.element(change("Special")).toHaveTextContent(shown("K"));
  await closeDialog();
  await press("g");
  await expect.poll(lines).toEqual(["sceneHeading: Mưa", "shot: "]);
});

test("Esc, Tab and a click elsewhere end the recording, and only then Esc closes Settings", async () => {
  await openDialog();
  const waiting = dialog.getByText("Press keys…");
  // Held keys must not press the button again.
  (change("Shot").element() as HTMLElement).focus();
  await type("{Enter>5/}");
  await expect.element(waiting).toBeVisible();
  await type("{Escape>5/}");
  await expect.element(waiting).not.toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 300));
  await expect.element(dialog).toBeVisible();
  await expect.element(change("Shot")).toHaveFocus();

  await type(" ");
  await expect.element(waiting).toBeVisible();
  await type("{Tab}");
  await expect.element(waiting).not.toBeInTheDocument();
  await userEvent.click(change("Shot"));
  await userEvent.click(change("Special"));
  await press("2");
  expect(settings.getState().settings.typeShortcuts).toMatchObject({
    shot: "g",
    special: "2",
  });
  await closeDialog();
});

test("letters typed by an input method while recording choose nothing", async () => {
  await openDialog();
  await userEvent.click(change("Shot"));
  // How some input methods write an accent: Backspace, then the new letter.
  await type("a1{Backspace}á {Enter}");
  await expectText(message, "with one letter or digit");
  await press("1");
  await expect.element(change("Shot")).toHaveTextContent(shown("1"));
  await closeDialog();
  expect(lines()).toEqual(["sceneHeading: Mưa"]);
});

test("only the fixed shortcuts that work are listed", async () => {
  await openDialog();
  const list = dialog.getByRole("list", { name: "Fixed shortcuts" });
  const items = [...list.element().children].map((item) => item.textContent);
  expect(items).toEqual(
    IS_MAC
      ? ["Save⌘S", "Save as⇧⌘S", "Undo⌘Z", "Redo⇧⌘Z", "Settings⌘,"]
      : [
          "SaveCtrl+S",
          "Save asCtrl+Shift+SF12",
          "UndoCtrl+Z",
          "RedoCtrl+Shift+Z",
          "SettingsCtrl+,",
        ],
  );
});

test("in a low window, the warning and Close stay visible", async () => {
  await page.viewport(1200, 400);
  store.write = () => Promise.resolve({ status: "failed" });
  await openDialog();
  const close = dialog.getByRole("button", { name: "Close" });
  for (const name of ["Scene Heading", "Shot"]) {
    await choose(name, name === "Shot" ? "1" : "2");
    await expect
      .element(dialog.getByText(/^This change could not be saved/))
      .toBeInViewport({ ratio: 1 });
    await expect.element(close).toBeInViewport({ ratio: 1 });
  }
});

test("a second click on the button ends the recording", async () => {
  await openDialog();
  const waiting = dialog.getByText("Press keys…");
  await userEvent.click(change("Shot"));
  await expect.element(waiting).toBeVisible();
  await userEvent.click(change("Shot"));
  await expect.element(waiting).not.toBeInTheDocument();
});
