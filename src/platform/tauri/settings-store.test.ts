import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { testSettingsStore } from "../../features/settings/settings-store-contract";
import { tauriSettingsStore } from "./settings-store";

beforeEach(() => vi.stubGlobal("window", globalThis));
afterEach(() => {
  clearMocks();
  vi.unstubAllGlobals();
});

// Stands for the commands in src-tauri/src/settings.rs, which has tests of its
// own for the file.
testSettingsStore("the store in Tauri", () => {
  let file: string | null = null;
  mockIPC((command, payload) => {
    if (command === "read_settings") return file;
    if (command === "write_settings") {
      file = (payload as { content: string }).content;
      return null;
    }
    throw new Error(`unknown command ${command}`);
  });
  return tauriSettingsStore;
});

test("an error of Tauri is a failure, not an exception", async () => {
  mockIPC(() => Promise.reject(new Error("refused")));
  expect(await tauriSettingsStore.read()).toEqual({ status: "failed" });
  expect(await tauriSettingsStore.write("{}")).toEqual({ status: "failed" });
});
