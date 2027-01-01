import { afterEach, describe, expect, test, vi } from "vitest";

import type {
  ScreenplayDocument,
  ScreenplayElement,
} from "../../core/screenplay";
import {
  createDocumentFile,
  type DocumentContent,
  saveStatus,
} from "./document-file";
import { createMemoryFileStore } from "./memory-file-store";
import type {
  ChooseSavePath,
  FileStore,
  IsSameFile,
  SavePlace,
  WriteResult,
} from "./ports";

const PATH = "C:\\Kịch bản\\Mưa Đêm ở Huế.scrx";
const OTHER_PATH = "C:\\Kịch bản\\Bản hai.scrx";
const NAMES = { untitled: "Chưa đặt tên", fileType: "Kịch bản" };
const LINE_ID = "7c1f0a0e-2b6d-4a43-8d0e-5b1c9a7e6f21";

/** Equal to another content with the same text, as in the editor after undo. */
class TypedText implements DocumentContent {
  constructor(private readonly text: string) {}
  get elements(): ScreenplayElement[] {
    const content = this.text ? [{ text: this.text }] : [];
    return [{ id: LINE_ID, type: "action", content }];
  }
  get hasText() {
    return this.text !== "";
  }
  equals(other: unknown) {
    return other instanceof TypedText && other.text === this.text;
  }
}

function open(stub: Partial<FileStore> = {}) {
  const files = new Map<string, string>();
  const memory = createMemoryFileStore(files);
  const store = { ...memory, ...stub };
  const fileStore = {
    ...memory,
    write: vi.fn<FileStore["write"]>((...args) => store.write(...args)),
  };
  /** What the dialog gives when the writer chooses this path. */
  const placeAt = (path: string): SavePlace => {
    const content = files.get(path);
    return {
      path,
      hash: content === undefined ? null : `hash of ${content}`,
    };
  };
  const chooseSavePath = vi.fn<ChooseSavePath>(() =>
    Promise.resolve(placeAt(PATH)),
  );
  const isSameFile = vi.fn<IsSameFile>((path, other) =>
    Promise.resolve(path.toLowerCase() === other.toLowerCase()),
  );
  const documentFile = createDocumentFile({
    fileStore,
    chooseSavePath,
    isSameFile,
  });
  let typed = new TypedText("");

  return {
    files,
    fileStore,
    memory,
    chooseSavePath,
    placeAt,
    isSameFile,
    documentFile,
    type: (text: string) => {
      typed = new TypedText(text);
    },
    save: () => documentFile.save(() => typed, NAMES),
    saveAs: () => documentFile.saveAs(() => typed, NAMES),
    status: () => saveStatus(documentFile.state.getState(), typed),
    problem: () => documentFile.state.getState().problem,
    file: () => documentFile.state.getState().file,
    document: (path: string) =>
      JSON.parse(files.get(path) ?? "null") as ScreenplayDocument,
    textIn: (path: string) =>
      (JSON.parse(files.get(path) ?? "null") as ScreenplayDocument).elements[0]
        ?.content[0]?.text,
  };
}

afterEach(() => vi.restoreAllMocks());

test("a blank screenplay has no status, and one with text is unsaved", () => {
  const screenplay = open();
  expect(screenplay.status()).toBe("none");
  screenplay.type("Mưa");
  expect(screenplay.status()).toBe("unsaved");
  screenplay.type("");
  expect(screenplay.status()).toBe("none");
});

test("the first save asks for a place and keeps the ID", async () => {
  const screenplay = open();
  const { id } = screenplay.documentFile.state.getState();
  screenplay.type("Mưa");
  await screenplay.save();

  expect(screenplay.chooseSavePath.mock.calls).toEqual([
    [
      {
        suggestedName: "Chưa đặt tên.scrx",
        fileType: "Kịch bản",
        extension: "scrx",
      },
    ],
  ]);
  expect(screenplay.document(PATH)).toMatchObject({
    id,
    elements: [{ id: LINE_ID }],
  });
  expect(screenplay.file()).toMatchObject({
    path: PATH,
    name: "Mưa Đêm ở Huế",
  });
  expect(screenplay.status()).toBe("saved");
});

test("later saves write the same file, without a question", async () => {
  const screenplay = open();
  await screenplay.save();
  const { id } = screenplay.document(PATH);
  screenplay.type("Mưa to");
  expect(screenplay.status()).toBe("unsaved");
  await screenplay.save();

  expect(screenplay.chooseSavePath).toHaveBeenCalledTimes(1);
  expect(screenplay.document(PATH).id).toBe(id);
  expect(screenplay.textIn(PATH)).toBe("Mưa to");
  expect(screenplay.status()).toBe("saved");
});

test("a file without text is unsaved after its text is deleted", async () => {
  const screenplay = open();
  screenplay.type("Mưa");
  await screenplay.save();
  screenplay.type("");
  expect(screenplay.status()).toBe("unsaved");
});

test("going back to what was saved counts as saved", async () => {
  const screenplay = open();
  screenplay.type("Mưa");
  await screenplay.save();
  screenplay.type("Mưa to");
  screenplay.type("Mưa");
  expect(screenplay.status()).toBe("saved");
});

test("text typed during a write stays unsaved", async () => {
  const screenplay = open();
  screenplay.type("Mưa");
  screenplay.fileStore.write.mockImplementationOnce((...args) => {
    screenplay.type("Mưa to");
    return screenplay.memory.write(...args);
  });
  await screenplay.save();
  expect(screenplay.textIn(PATH)).toBe("Mưa");
  expect(screenplay.status()).toBe("unsaved");
});

describe("Save As", () => {
  test("writes a copy with a new ID and the same element IDs, and goes on with it", async () => {
    const screenplay = open();
    screenplay.type("Mưa");
    await screenplay.save();
    const original = screenplay.files.get(PATH);
    const { id } = screenplay.document(PATH);

    screenplay.type("Mưa to");
    screenplay.chooseSavePath.mockResolvedValueOnce(
      screenplay.placeAt(OTHER_PATH),
    );
    await screenplay.saveAs();
    const copy = screenplay.document(OTHER_PATH);
    expect(copy.id).not.toBe(id);
    expect(copy.elements[0]?.id).toBe(LINE_ID);
    expect(screenplay.chooseSavePath).toHaveBeenLastCalledWith(
      expect.objectContaining({ suggestedName: "Mưa Đêm ở Huế.scrx" }),
    );

    screenplay.type("Mưa rất to");
    await screenplay.save();
    expect(screenplay.document(OTHER_PATH).id).toBe(copy.id);
    expect(screenplay.textIn(OTHER_PATH)).toBe("Mưa rất to");
    expect(screenplay.files.get(PATH)).toBe(original);
  });

  test("of a screenplay that has no file yet keeps the ID", async () => {
    const screenplay = open();
    const { id } = screenplay.documentFile.state.getState();
    await screenplay.saveAs();
    expect(screenplay.document(PATH).id).toBe(id);
  });

  test("replaces a file that the writer confirmed, through its hash", async () => {
    const screenplay = open();
    screenplay.files.set(PATH, "cũ");
    screenplay.type("Mưa");
    await screenplay.saveAs();
    expect(screenplay.textIn(PATH)).toBe("Mưa");
    expect(
      screenplay.fileStore.write.mock.calls.map(([, , expected]) => expected),
    ).toEqual([null, "hash of cũ"]);
    expect(screenplay.problem()).toBeNull();
  });

  test("does not replace a file that changes again after that", async () => {
    const screenplay = open();
    screenplay.files.set(PATH, "cũ");
    screenplay.type("Mưa");
    screenplay.fileStore.write.mockImplementationOnce(async (...args) => {
      const result = await screenplay.memory.write(...args);
      screenplay.files.set(PATH, "của người khác");
      return result;
    });
    await screenplay.saveAs();
    expect(screenplay.files.get(PATH)).toBe("của người khác");
    expect(screenplay.problem()?.reason).toBe("changedOutside");
    expect(screenplay.file()).toBeNull();
    expect(screenplay.status()).toBe("unsaved");
  });

  test("does not replace a file that appears after the dialog", async () => {
    const screenplay = open();
    screenplay.type("Mưa");
    screenplay.chooseSavePath.mockImplementationOnce(() => {
      const place = screenplay.placeAt(PATH);
      screenplay.files.set(PATH, "của người khác");
      return Promise.resolve(place);
    });
    await screenplay.saveAs();
    expect(screenplay.files.get(PATH)).toBe("của người khác");
    expect(screenplay.problem()?.reason).toBe("changedOutside");
    expect(screenplay.status()).toBe("unsaved");
  });

  test("onto the open file that succeeded without an answer does not block Save", async () => {
    const screenplay = open();
    await screenplay.save();
    screenplay.type("một");
    screenplay.fileStore.write.mockImplementationOnce(async (...args) => {
      await screenplay.memory.write(...args);
      return { status: "failed", reason: "unavailable" };
    });
    await screenplay.saveAs();
    expect(screenplay.status()).toBe("unsaved");

    screenplay.type("hai");
    await screenplay.save();
    expect(screenplay.problem()).toBeNull();
    expect(screenplay.textIn(PATH)).toBe("hai");
  });

  test("onto the open file works while an earlier save is still running", async () => {
    const screenplay = open();
    await screenplay.save();
    const { id } = screenplay.document(PATH);
    screenplay.type("Mưa");
    const place = screenplay.placeAt(PATH);
    screenplay.chooseSavePath.mockResolvedValueOnce(place);
    await Promise.all([screenplay.save(), screenplay.saveAs()]);
    expect(screenplay.fileStore.write).toHaveBeenCalledTimes(3);
    expect(screenplay.problem()).toBeNull();
    expect(screenplay.status()).toBe("saved");
    expect(screenplay.document(PATH).id).toBe(id);
  });

  test("changes nothing when the writer cancels", async () => {
    const screenplay = open();
    screenplay.type("Mưa");
    await screenplay.save();
    const before = screenplay.documentFile.state.getState();
    screenplay.chooseSavePath.mockResolvedValueOnce(null);
    await screenplay.saveAs();
    expect(screenplay.documentFile.state.getState()).toBe(before);
    expect(screenplay.fileStore.write).toHaveBeenCalledTimes(1);
  });

  test("keeps the first file and its ID when the copy fails", async () => {
    const screenplay = open();
    screenplay.type("Mưa");
    await screenplay.save();
    const before = screenplay.documentFile.state.getState();
    screenplay.chooseSavePath.mockResolvedValueOnce(
      screenplay.placeAt(OTHER_PATH),
    );
    screenplay.fileStore.write.mockResolvedValueOnce({
      status: "failed",
      reason: "diskFull",
    });
    await screenplay.saveAs();
    expect(screenplay.documentFile.state.getState()).toEqual({
      ...before,
      problem: { name: "Bản hai", reason: "diskFull" },
    });
  });
});

describe("a file that is not as it was", () => {
  test.each([
    ["changed by another program", "changedOutside"],
    ["gone", "missing"],
  ])("%s is left alone and stays unsaved", async (_name, reason) => {
    const screenplay = open();
    screenplay.type("Mưa");
    await screenplay.save();
    const original = screenplay.files.get(PATH) ?? "";
    if (reason === "missing") screenplay.files.delete(PATH);
    else screenplay.files.set(PATH, "của người khác");
    const outside = screenplay.files.get(PATH);

    // Also when nothing was typed since the last save.
    await screenplay.save();
    expect(screenplay.files.get(PATH)).toBe(outside);
    expect(screenplay.problem()).toEqual({ name: "Mưa Đêm ở Huế", reason });
    expect(screenplay.status()).toBe("unsaved");

    await screenplay.save();
    expect(screenplay.files.get(PATH)).toBe(outside);

    // The other program takes its change back.
    screenplay.files.set(PATH, original);
    await screenplay.save();
    expect(screenplay.problem()).toBeNull();
    expect(screenplay.status()).toBe("saved");
  });

  test("leads to Save As, which solves it", async () => {
    const screenplay = open();
    await screenplay.save();
    screenplay.files.set(PATH, "của người khác");
    screenplay.type("Mưa");
    await screenplay.save();
    screenplay.chooseSavePath.mockResolvedValueOnce(
      screenplay.placeAt(OTHER_PATH),
    );
    await screenplay.saveAs();
    expect(screenplay.files.get(PATH)).toBe("của người khác");
    expect(screenplay.textIn(OTHER_PATH)).toBe("Mưa");
    expect(screenplay.problem()).toBeNull();
    expect(screenplay.status()).toBe("saved");
  });
});

describe("a failed write", () => {
  test.each(["noPermission", "diskFull", "locked", "unavailable"] as const)(
    "%s keeps the screenplay unsaved and its file as it was",
    async (reason) => {
      const screenplay = open();
      screenplay.type("Mưa");
      await screenplay.save();
      const file = screenplay.file();
      screenplay.type("Mưa to");
      screenplay.fileStore.write.mockResolvedValueOnce({
        status: "failed",
        reason,
      });
      await screenplay.save();
      expect(screenplay.problem()).toEqual({ name: "Mưa Đêm ở Huế", reason });
      expect(screenplay.status()).toBe("unsaved");
      expect(screenplay.file()).toBe(file);

      await screenplay.save();
      expect(screenplay.problem()).toBeNull();
      expect(screenplay.textIn(PATH)).toBe("Mưa to");
    },
  );

  test("the first save that fails leaves the screenplay without a file", async () => {
    const screenplay = open({
      write: () => Promise.resolve({ status: "failed", reason: "diskFull" }),
    });
    screenplay.type("Mưa");
    await screenplay.save();
    expect(screenplay.file()).toBeNull();
    expect(screenplay.status()).toBe("unsaved");
  });

  test("a write that succeeded without an answer is not taken for another program", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const screenplay = open();
    await screenplay.save();
    screenplay.type("một");
    screenplay.fileStore.write.mockImplementationOnce(async (...args) => {
      await screenplay.memory.write(...args);
      return { status: "failed", reason: "unavailable" };
    });
    await screenplay.save();
    expect(screenplay.status()).toBe("unsaved");
    screenplay.type("hai");
    screenplay.fileStore.write.mockRejectedValueOnce(new Error("no answer"));
    await screenplay.save();

    screenplay.type("ba");
    await screenplay.save();
    expect(screenplay.problem()).toBeNull();
    expect(screenplay.textIn(PATH)).toBe("ba");

    // A change by another program is still found.
    screenplay.type("bốn");
    screenplay.files.set(PATH, "của người khác");
    await screenplay.save();
    expect(screenplay.files.get(PATH)).toBe("của người khác");
    expect(screenplay.problem()?.reason).toBe("changedOutside");
  });

  test("an unexpected error is a failed save too, and later saves still run", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const screenplay = open();
    screenplay.type("Mưa");
    await screenplay.save();
    screenplay.type("Mưa to");
    screenplay.fileStore.write.mockRejectedValueOnce(new Error("no answer"));
    await screenplay.save();
    expect(screenplay.problem()?.reason).toBe("unavailable");
    expect(screenplay.status()).toBe("unsaved");
    await screenplay.save();
    expect(screenplay.textIn(PATH)).toBe("Mưa to");
    expect(screenplay.status()).toBe("saved");
  });

  test("content that cannot be read is a failed save too", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const screenplay = open();
    await screenplay.save();
    screenplay.type("Mưa");
    const broken = () => {
      throw new Error("no editor");
    };
    await screenplay.documentFile.save(broken, NAMES);
    expect(screenplay.problem()?.reason).toBe("unavailable");
    await screenplay.save();
    expect(screenplay.textIn(PATH)).toBe("Mưa");
  });

  test("a dialog that cannot open is reported, and can be tried again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const screenplay = open();
    screenplay.type("Mưa");
    screenplay.chooseSavePath.mockRejectedValueOnce(new Error("no dialog"));
    await screenplay.save();
    expect(screenplay.problem()?.reason).toBe("unavailable");
    await screenplay.save();
    expect(screenplay.status()).toBe("saved");
  });

  test("the writer can close the message", async () => {
    const screenplay = open({
      write: () => Promise.resolve({ status: "failed", reason: "locked" }),
    });
    await screenplay.save();
    screenplay.documentFile.closeProblem();
    expect(screenplay.problem()).toBeNull();
  });
});

describe("one at a time", () => {
  test("a write starts only after the one before, with the text and hash of that moment", async () => {
    const screenplay = open();
    await screenplay.save();
    let running = 0;
    screenplay.fileStore.write.mockImplementation(async (...args) => {
      running += 1;
      expect(running).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running -= 1;
      return screenplay.memory.write(...args);
    });
    screenplay.type("một");
    const saves = [screenplay.save(), screenplay.save()];
    screenplay.type("hai");
    saves.push(screenplay.save());
    await Promise.all(saves);
    expect(screenplay.problem()).toBeNull();
    expect(screenplay.textIn(PATH)).toBe("hai");
    expect(screenplay.status()).toBe("saved");
  });

  test("saving again during the first write does not ask for a place again", async () => {
    const screenplay = open();
    screenplay.type("Mưa");
    let finish: (result: WriteResult) => void = () => {};
    screenplay.fileStore.write.mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const first = screenplay.save();
    await vi.waitFor(() =>
      expect(screenplay.fileStore.write).toHaveBeenCalledTimes(1),
    );
    const second = screenplay.save();
    screenplay.files.set(PATH, "một");
    finish({ status: "saved", hash: "hash of một" });
    await Promise.all([first, second]);
    expect(screenplay.chooseSavePath).toHaveBeenCalledTimes(1);
    expect(screenplay.textIn(PATH)).toBe("Mưa");
  });

  test("only one dialog opens", async () => {
    const screenplay = open();
    await Promise.all([screenplay.save(), screenplay.save()]);
    expect(screenplay.chooseSavePath).toHaveBeenCalledTimes(1);
  });
});

describe("what the app knows about the file", () => {
  type Command = "Save" | "Save As, same path" | "Save As, new path";
  const commands: Command[] = [
    "Save",
    "Save As, same path",
    "Save As, new path",
  ];
  const outsides = ["unchanged", "changed", "deleted"] as const;
  const cases = commands.flatMap((command) =>
    outsides.flatMap((outside) =>
      [true, false].flatMap((works) =>
        [true, false].map((typed) => ({ command, outside, works, typed })),
      ),
    ),
  );

  test.each(cases)(
    "$command, file $outside, write works: $works, typed: $typed",
    async ({ command, outside, works, typed }) => {
      const screenplay = open();
      screenplay.type("một");
      await screenplay.save();
      const before = screenplay.documentFile.state.getState();
      const { id } = before;

      if (outside === "changed") screenplay.files.set(PATH, "của người khác");
      if (outside === "deleted") screenplay.files.delete(PATH);
      const onDisk = screenplay.files.get(PATH);
      const text = typed ? "hai" : "một";
      screenplay.type(text);
      const statusBefore = screenplay.status();
      if (!works) {
        screenplay.fileStore.write.mockResolvedValue({
          status: "failed",
          reason: "locked",
        });
      }

      if (command === "Save") await screenplay.save();
      else {
        const isCopy = command === "Save As, new path";
        screenplay.chooseSavePath.mockResolvedValueOnce({
          ...screenplay.placeAt(isCopy ? OTHER_PATH : PATH),
          path: isCopy ? OTHER_PATH : PATH.toUpperCase(),
        });
        await screenplay.saveAs();
      }
      const after = screenplay.documentFile.state.getState();

      if (command === "Save As, new path") {
        // The first file is never touched.
        expect(screenplay.files.get(PATH)).toBe(onDisk);
        if (works) {
          expect(after.file?.path).toBe(OTHER_PATH);
          expect(after.id).not.toBe(id);
          expect(screenplay.document(OTHER_PATH).id).toBe(after.id);
          expect(screenplay.textIn(OTHER_PATH)).toBe(text);
          expect(screenplay.status()).toBe("saved");
        } else {
          expect(after).toEqual({
            ...before,
            problem: { name: "Bản hai", reason: "locked" },
          });
          expect(screenplay.status()).toBe(statusBefore);
          expect(screenplay.files.has(OTHER_PATH)).toBe(false);
        }
        return;
      }

      expect(after.file?.path).toBe(PATH);
      expect(after.id).toBe(id);
      expect([...screenplay.files.keys()].length).toBeLessThanOrEqual(1);
      // Save asks nobody, so it replaces only the file as it was.
      const replaces = works && (command !== "Save" || outside === "unchanged");
      if (replaces) {
        expect(screenplay.document(PATH).id).toBe(id);
        expect(screenplay.textIn(PATH)).toBe(text);
        expect(after.problem).toBeNull();
        expect(screenplay.status()).toBe("saved");
      } else {
        expect(screenplay.files.get(PATH)).toBe(onDisk);
        expect(after.file).toEqual(before.file);
        expect(after.problem).not.toBeNull();
        expect(screenplay.status()).toBe("unsaved");
        // Going back to the old text does not make it saved.
        screenplay.type("một");
        expect(screenplay.status()).toBe("unsaved");
      }
    },
  );

  test("if nobody can say whether two paths are one file, nothing is written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const screenplay = open();
    await screenplay.save();
    screenplay.isSameFile.mockRejectedValueOnce(new Error("no answer"));
    await screenplay.saveAs();
    expect(screenplay.fileStore.write).toHaveBeenCalledTimes(1);
    expect(screenplay.problem()?.reason).toBe("unavailable");
  });
});
