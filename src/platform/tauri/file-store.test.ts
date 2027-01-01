import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { startFileStoreBridge } from "../../../scripts/file-store-bridge";
import { describeFileStore } from "../../features/document-file/file-store-contract";
import { fileStore } from "./file-store";

// The real commands in Rust, on a real disk. Only the webview is missing.
const bridge = startFileStoreBridge();

beforeAll(() => {
  vi.stubGlobal("window", globalThis);
  mockIPC((command, payload) => bridge.invoke(command, payload));
});
afterEach(() => bridge.removeFolders());
afterAll(() => {
  clearMocks();
  vi.unstubAllGlobals();
  bridge.stop();
});

describeFileStore("the file store of Tauri", async () => {
  const folder = await bridge.createFolder();
  return {
    store: {
      read: async (path) => {
        await bridge.choose(path);
        return fileStore.read(path);
      },
      write: async (path, content, expectedHash) => {
        await bridge.choose(path);
        return fileStore.write(path, content, expectedHash);
      },
    },
    ...folder,
  };
});

test("a file that the writer did not choose is neither read nor written", async () => {
  const folder = await bridge.createFolder();
  await folder.put("a.scrx", "cũ");
  const path = folder.path("a.scrx");
  await expect(fileStore.read(path)).rejects.toThrow("noPermission");
  expect(await fileStore.write(path, "mới", null)).toEqual({
    status: "failed",
    reason: "noPermission",
  });
  expect(await folder.get("a.scrx")).toBe("cũ");
});
