import { beforeEach, describe, expect, test } from "vitest";

import type { FileStore } from "./ports";

/** A file store with an empty folder, and what another program does there. */
export interface FileStoreFolder {
  store: FileStore;
  /** The path of a file with this name, whether it exists or not. */
  path(name: string): string;
  put(name: string, content: string): Promise<void>;
  /** `null` when there is no such file. */
  get(name: string): Promise<string | null>;
  remove(name: string): Promise<void>;
  names(): Promise<string[]>;
}

/** What every file store must do. */
export function describeFileStore(
  name: string,
  openFolder: () => Promise<FileStoreFolder>,
) {
  describe(name, () => {
    let folder: FileStoreFolder;
    let store: FileStore;
    beforeEach(async () => {
      folder = await openFolder();
      store = folder.store;
    });

    /** Writes a new file and gives its hash. */
    async function create(name: string, content: string): Promise<string> {
      const result = await store.write(folder.path(name), content, null);
      if (result.status !== "saved") throw new Error(JSON.stringify(result));
      return result.hash;
    }

    describe.each(["NFC", "NFD"])("with a Vietnamese name in %s", (form) => {
      const name = "Mưa Đêm ở Huế.scrx".normalize(form);

      test("a new file holds exactly the text and is read with the same hash", async () => {
        const content = `Tiếng\n${"Tiếng".normalize("NFD")}\r\n\t"\\" 🌧\n`;
        const hash = await create(name, content);
        expect(await folder.get(name)).toBe(content);
        expect(await store.read(folder.path(name))).toEqual({ content, hash });
        expect(await folder.names()).toEqual([name]);
      });

      test("the hash of each write allows the next one", async () => {
        const first = await create(name, "một");
        const second = await store.write(folder.path(name), "hai", first);
        expect(second).toMatchObject({ status: "saved" });
        if (second.status !== "saved") return;
        expect(
          await store.write(folder.path(name), "ba", second.hash),
        ).toMatchObject({ status: "saved" });
        expect(await folder.get(name)).toBe("ba");
        expect(await folder.names()).toEqual([name]);
      });

      test("a file that another program changed is not overwritten", async () => {
        const hash = await create(name, "một");
        await folder.put(name, "của người khác");
        const { hash: actualHash } = await store.read(folder.path(name));
        expect(await store.write(folder.path(name), "hai", hash)).toEqual({
          status: "conflict",
          actualHash,
        });
        expect(await folder.get(name)).toBe("của người khác");
        expect(await folder.names()).toEqual([name]);
      });
    });

    test("a file that exists is replaced only with the hash from the conflict", async () => {
      await folder.put("a.scrx", "cũ");
      const path = folder.path("a.scrx");
      const result = await store.write(path, "mới", null);
      expect(result).toEqual({
        status: "conflict",
        actualHash: (await store.read(path)).hash,
      });
      expect(await folder.get("a.scrx")).toBe("cũ");
      if (result.status !== "conflict") return;
      expect(await store.write(path, "mới", result.actualHash)).toMatchObject({
        status: "saved",
      });
      expect(await folder.get("a.scrx")).toBe("mới");
    });

    test("a file that is gone is not created again", async () => {
      const hash = await create("a.scrx", "một");
      await folder.remove("a.scrx");
      expect(await store.write(folder.path("a.scrx"), "hai", hash)).toEqual({
        status: "conflict",
        actualHash: null,
      });
      expect(await folder.names()).toEqual([]);
    });

    test("only the same text has the same hash", async () => {
      const hash = await create("a.scrx", "một");
      expect(await create("b.scrx", "một")).toBe(hash);
      expect(await create("c.scrx", "một ")).not.toBe(hash);
    });

    test("a missing file cannot be read", async () => {
      await expect(store.read(folder.path("a.scrx"))).rejects.toThrow(
        "unavailable",
      );
    });
  });
}
