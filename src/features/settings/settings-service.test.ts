import { expect, test } from "vitest";

import { inMemorySettingsStore } from "./in-memory-settings-store";
import type { SettingsStore } from "./ports";
import type { Settings } from "./settings-file";
import { openSettings, type SettingsService } from "./settings-service";

const DEFAULTS: Settings = { language: "en" };

/** Waits until the changes made so far are stored, or have failed. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

async function contentOf(store: SettingsStore): Promise<unknown> {
  const file = await store.read();
  return file.status === "read" ? JSON.parse(file.content) : file.status;
}

const languageOf = (settings: SettingsService) =>
  settings.getState().settings.language;

test.each([
  ["a missing file", undefined],
  ["an empty file", ""],
  ["a file that is cut off", '{"language": "v'],
  ["a list", '["vi"]'],
  ["null", "null"],
  ["a text", '"vi"'],
  ["a missing value", "{}"],
  ["a language that does not exist", '{"language": "fr"}'],
  ["the name of a built-in property", '{"language": "toString"}'],
  ["a value of another type", '{"language": ["vi"]}'],
])("%s gives the default", async (_name, content) => {
  const store = inMemorySettingsStore(content);
  const settings = await openSettings(store, DEFAULTS);
  expect(settings.getState()).toEqual({ settings: DEFAULTS, isStored: true });
});

test("a stored language comes before the default, also beside a bad value", async () => {
  const store = inMemorySettingsStore('{"other": 7, "language": "vi"}');
  expect(languageOf(await openSettings(store, DEFAULTS))).toBe("vi");
});

test("a byte order mark does not hide the values", async () => {
  const store = inMemorySettingsStore('\uFEFF{"language": "vi"}');
  expect(languageOf(await openSettings(store, DEFAULTS))).toBe("vi");
});

test("nothing is written until the writer changes something", async () => {
  const store = inMemorySettingsStore();
  await openSettings(store, DEFAULTS);
  await settle();
  expect(await contentOf(store)).toBe("missing");
});

test("a change applies at once and is there after a restart", async () => {
  const store = inMemorySettingsStore();
  const settings = await openSettings(store, DEFAULTS);
  const seen: string[] = [];
  settings.subscribe(() => seen.push(languageOf(settings)));

  settings.change({ language: "vi" });
  expect(seen).toEqual(["vi"]);

  await settle();
  expect(settings.getState().isStored).toBe(true);
  expect(languageOf(await openSettings(store, DEFAULTS))).toBe("vi");
});

test("a change keeps the other values in the file", async () => {
  const store = inMemorySettingsStore('{"other": [1], "language": "en"}');
  const settings = await openSettings(store, DEFAULTS);
  settings.change({ language: "vi" });
  await settle();
  expect(await contentOf(store)).toEqual({ other: [1], language: "vi" });
});

test("a change replaces a damaged file", async () => {
  const store = inMemorySettingsStore("{");
  const settings = await openSettings(store, DEFAULTS);
  settings.change({ language: "vi" });
  await settle();
  expect(await contentOf(store)).toEqual({ language: "vi" });
});

test("a change that cannot be stored applies, and a later one stores both", async () => {
  const store = inMemorySettingsStore();
  let isBroken = true;
  const settings = await openSettings(
    {
      ...store,
      write: (content) =>
        isBroken ? Promise.resolve({ status: "failed" }) : store.write(content),
    },
    DEFAULTS,
  );

  settings.change({ language: "vi" });
  await settle();
  expect(settings.getState()).toEqual({
    settings: { language: "vi" },
    isStored: false,
  });

  isBroken = false;
  settings.change({});
  await settle();
  expect(settings.getState().isStored).toBe(true);
  expect(await contentOf(store)).toEqual({ language: "vi" });
});

test("a file that cannot be read gives the defaults and is not overwritten", async () => {
  const written: string[] = [];
  const settings = await openSettings(
    {
      read: () => Promise.resolve({ status: "failed" }),
      write(content) {
        written.push(content);
        return Promise.resolve({ status: "saved" });
      },
    },
    DEFAULTS,
  );
  expect(settings.getState().settings).toEqual(DEFAULTS);

  settings.change({ language: "vi" });
  await settle();
  expect(written).toEqual([]);
  expect(settings.getState()).toEqual({
    settings: { language: "vi" },
    isStored: false,
  });
});

test("writes never overlap, and the last change stays", async () => {
  const store = inMemorySettingsStore();
  let writesRunning = 0;
  let mostAtOnce = 0;
  let firstWriteIsSlow = true;
  const settings = await openSettings(
    {
      ...store,
      async write(content) {
        mostAtOnce = Math.max(mostAtOnce, ++writesRunning);
        if (firstWriteIsSlow) {
          firstWriteIsSlow = false;
          await settle();
        }
        writesRunning--;
        return store.write(content);
      },
    },
    DEFAULTS,
  );

  settings.change({ language: "vi" });
  settings.change({ language: "en" });
  settings.change({ language: "vi" });
  settings.change({ language: "en" });
  await settle();
  await settle();
  expect(mostAtOnce).toBe(1);
  expect(await contentOf(store)).toEqual({ language: "en" });
});
