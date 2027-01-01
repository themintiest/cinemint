import { describe, expect, test } from "vitest";

import type { SettingsStore } from "./ports";

/** What every settings store must do. `open` gives one without a file. */
export function testSettingsStore(name: string, open: () => SettingsStore) {
  describe(name, () => {
    test("has nothing to read before the first write", async () => {
      expect(await open().read()).toEqual({ status: "missing" });
    });

    test.each([
      ["JSON", '{\n  "language": "vi"\n}\n'],
      ["Vietnamese in NFC", "Mưa Đêm ở Huế".normalize("NFC")],
      ["Vietnamese in NFD", "Mưa Đêm ở Huế".normalize("NFD")],
      ["text that is not JSON", "{"],
      ["an empty text", ""],
    ])("gives back %s exactly as written", async (_name, content) => {
      const store = open();
      expect(await store.write(content)).toEqual({ status: "saved" });
      expect(await store.read()).toEqual({ status: "read", content });
    });

    test("keeps only the last text", async () => {
      const store = open();
      await store.write("a longer first text");
      await store.write("second");
      expect(await store.read()).toEqual({ status: "read", content: "second" });
    });
  });
}
