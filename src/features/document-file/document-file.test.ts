import { afterEach, describe, expect, test, vi } from "vitest";

import { DEFAULT_PAGE_STYLE } from "../../core/page-style";
import type {
  ScreenplayDocument,
  ScreenplayElement,
} from "../../core/screenplay";
import {
  type AskAboutUnsavedChanges,
  createDocumentFile,
  type DocumentContent,
  saveStatus,
  type ScreenplayEditor,
} from "./document-file";
import { createMemoryFileStore } from "./memory-file-store";
import type {
  ChooseOpenPath,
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
  constructor(readonly text: string) {}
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
  const chooseOpenPath = vi.fn<ChooseOpenPath>(() =>
    Promise.resolve(OTHER_PATH),
  );
  const documentFile = createDocumentFile({
    fileStore,
    chooseOpenPath,
    chooseSavePath,
    isSameFile,
  });
  let typed = new TypedText("");
  const editor = {
    read: vi.fn(() => typed),
    endWord: vi.fn<ScreenplayEditor["endWord"]>(() => Promise.resolve()),
    waitUntilFree: vi.fn<ScreenplayEditor["waitUntilFree"]>(() =>
      Promise.resolve(),
    ),
    load: vi.fn<ScreenplayEditor["load"]>((elements) => {
      typed = new TypedText(elements[0]?.content[0]?.text ?? "");
      return typed;
    }),
  };
  const ask = vi.fn<AskAboutUnsavedChanges>(() => Promise.resolve("cancel"));

  return {
    files,
    fileStore,
    memory,
    chooseOpenPath,
    chooseSavePath,
    editor,
    ask,
    placeAt,
    isSameFile,
    documentFile,
    type: (text: string) => {
      typed = new TypedText(text);
    },
    save: () => documentFile.save(() => typed, NAMES),
    saveAs: () => documentFile.saveAs(() => typed, NAMES),
    startNew: () => documentFile.startNew(editor, ask, NAMES),
    openFile: () => documentFile.open(editor, ask, NAMES),
    text: () => typed.text,
    openProblem: () => documentFile.state.getState().openProblem,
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

/** A file as the app writes it, with one line. */
function fileWith(text: string, changes: object = {}): string {
  return JSON.stringify({
    format: "cinemint",
    schemaVersion: 1,
    id: OTHER_ID,
    titlePage: { title: "Bản hai", author: "", titleFontSizePt: 14 },
    pageStyle: { ...DEFAULT_PAGE_STYLE, pageSize: "Letter" },
    elements: [{ id: LINE_ID, type: "action", content: [{ text }] }],
    ...changes,
  });
}
const OTHER_ID = "0b9d7a52-6f0c-4c1e-9a53-3d1f4f6f2a10";

/** A promise that the test ends. */
function later<T>() {
  let finish: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => (finish = resolve));
  return { promise, finish: (value: T) => finish(value) };
}

describe("Open", () => {
  test.each(["NFC", "NFD"])(
    "a file with a name in %s replaces everything, and is saved at that exact path",
    async (form) => {
      const path = `C:\\Kịch bản\\${"Mưa Đêm ở Huế".normalize(form)}.scrx`;
      const screenplay = open();
      screenplay.files.set(path, fileWith("Bão".normalize("NFD")));
      const onDisk = screenplay.files.get(path);
      screenplay.chooseOpenPath.mockResolvedValueOnce(path);
      expect(await screenplay.openFile()).toBe(true);

      expect(screenplay.chooseOpenPath).toHaveBeenCalledWith({
        fileType: "Kịch bản",
        extension: "scrx",
      });
      expect(screenplay.ask).not.toHaveBeenCalled();
      expect(screenplay.documentFile.state.getState()).toMatchObject({
        id: OTHER_ID,
        titlePage: { title: "Bản hai", titleFontSizePt: 14 },
        pageStyle: { pageSize: "Letter" },
        file: { path, name: "Mưa Đêm ở Huế".normalize(form) },
        problem: null,
        openProblem: null,
      });
      expect(screenplay.editor.load).toHaveBeenCalledWith(
        [{ id: LINE_ID, type: "action", content: [{ text: "Bão" }] }],
        { ...DEFAULT_PAGE_STYLE, pageSize: "Letter" },
      );
      // Repairing is not an edit, and writes nothing.
      expect(screenplay.status()).toBe("saved");
      expect(screenplay.files.get(path)).toBe(onDisk);
      expect(screenplay.fileStore.write).not.toHaveBeenCalled();

      screenplay.type("Bão to");
      await screenplay.save();
      expect(screenplay.problem()).toBeNull();
      expect(screenplay.document(path)).toMatchObject({
        id: OTHER_ID,
        titlePage: { title: "Bản hai" },
        pageStyle: { pageSize: "Letter" },
      });
      expect(screenplay.textIn(path)).toBe("Bão to");
      expect([...screenplay.files.keys()]).toEqual([path]);
    },
  );

  test.each([
    ["a newer version", fileWith("", { schemaVersion: 2 }), "newerVersion"],
    ["damage", fileWith("Bão").slice(0, 100), "damaged"],
  ])(
    "%s is reported, and nothing else happens",
    async (_name, file, reason) => {
      const screenplay = open();
      screenplay.type("Mưa");
      await screenplay.save();
      screenplay.type("Mưa to");
      const before = screenplay.documentFile.state.getState();
      screenplay.files.set(OTHER_PATH, file);
      expect(await screenplay.openFile()).toBe(false);

      expect(screenplay.documentFile.state.getState()).toEqual({
        ...before,
        openProblem: { name: "Bản hai", reason },
      });
      expect(screenplay.ask).not.toHaveBeenCalled();
      expect(screenplay.editor.load).not.toHaveBeenCalled();
      await screenplay.save();
      expect(screenplay.textIn(PATH)).toBe("Mưa to");
      expect(screenplay.files.get(OTHER_PATH)).toBe(file);

      screenplay.documentFile.closeOpenProblem();
      expect(screenplay.openProblem()).toBeNull();
    },
  );

  test.each([
    ["notText", "damaged"],
    ["noPermission", "noPermission"],
    ["locked", "locked"],
    ["unavailable", "unavailable"],
    ["something else", "unavailable"],
  ])("a read that fails with %s is %s", async (message, reason) => {
    const screenplay = open();
    screenplay.fileStore.read = () => Promise.reject(new Error(message));
    expect(await screenplay.openFile()).toBe(false);
    expect(screenplay.openProblem()).toEqual({ name: "Bản hai", reason });
    expect(screenplay.file()).toBeNull();
  });

  test("the file that is already open is not loaded again, also by another path", async () => {
    const screenplay = open();
    screenplay.type("Mưa");
    await screenplay.save();
    screenplay.type("Mưa to");
    const before = screenplay.documentFile.state.getState();
    screenplay.chooseOpenPath.mockResolvedValueOnce(PATH.toUpperCase());
    expect(await screenplay.openFile()).toBe(false);
    expect(screenplay.documentFile.state.getState()).toEqual(before);
    expect(screenplay.ask).not.toHaveBeenCalled();
    expect(screenplay.text()).toBe("Mưa to");
  });

  test("changes nothing when the writer cancels the dialog", async () => {
    const screenplay = open();
    screenplay.type("Mưa");
    const before = screenplay.documentFile.state.getState();
    screenplay.chooseOpenPath.mockResolvedValueOnce(null);
    expect(await screenplay.openFile()).toBe(false);
    expect(screenplay.documentFile.state.getState()).toEqual(before);
    expect(screenplay.ask).not.toHaveBeenCalled();
  });

  test("an unexpected error keeps the screenplay, and Open works again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const screenplay = open();
    screenplay.files.set(OTHER_PATH, fileWith("Bão"));
    const { id } = screenplay.documentFile.state.getState();
    const broken = () => {
      throw new Error("broken");
    };
    screenplay.chooseOpenPath.mockRejectedValueOnce(new Error("no dialog"));
    expect(await screenplay.openFile()).toBe(false);
    expect(screenplay.openProblem()?.reason).toBe("unavailable");
    screenplay.editor.load.mockImplementationOnce(broken);
    expect(await screenplay.openFile()).toBe(false);
    expect(screenplay.documentFile.state.getState()).toMatchObject({
      id,
      file: null,
      openProblem: { name: "Bản hai", reason: "unavailable" },
    });
    expect(await screenplay.openFile()).toBe(true);
    expect(screenplay.openProblem()).toBeNull();
  });

  test("only one dialog of the system opens", async () => {
    const screenplay = open();
    const choice = later<string | null>();
    screenplay.chooseOpenPath.mockReturnValueOnce(choice.promise);
    const first = screenplay.openFile();
    // Also while the last word ends, before the dialog is there.
    expect(await screenplay.saveAs()).toBe(false);
    await vi.waitFor(() =>
      expect(screenplay.chooseOpenPath).toBeCalledTimes(1),
    );
    expect(await screenplay.openFile()).toBe(false);
    expect(await screenplay.startNew()).toBe(false);
    expect(await screenplay.saveAs()).toBe(false);
    choice.finish(null);
    await first;
    expect(screenplay.chooseOpenPath).toBeCalledTimes(1);
    expect(screenplay.chooseSavePath).not.toBeCalled();
  });

  test("a failed save of the last screenplay does not excuse a change in the new file", async () => {
    const screenplay = open();
    screenplay.type("Mưa");
    await screenplay.save();
    screenplay.type("Bão");
    screenplay.fileStore.write.mockResolvedValueOnce({
      status: "failed",
      reason: "locked",
    });
    await screenplay.save();
    const attempt = screenplay.fileStore.write.mock.calls.at(-1)?.[1] ?? "";
    screenplay.files.set(OTHER_PATH, fileWith("Gió"));
    screenplay.ask.mockResolvedValueOnce("dontSave");
    await screenplay.openFile();
    expect(screenplay.problem()).toBeNull();
    screenplay.files.set(OTHER_PATH, attempt);
    await screenplay.save();
    expect(screenplay.problem()?.reason).toBe("changedOutside");
    expect(screenplay.files.get(OTHER_PATH)).toBe(attempt);
  });
});

describe("New", () => {
  test("starts a blank screenplay with an ID of its own, which has no file", async () => {
    const screenplay = open();
    screenplay.files.set(OTHER_PATH, fileWith("Bão"));
    await screenplay.openFile();
    expect(await screenplay.startNew()).toBe(true);
    const state = screenplay.documentFile.state.getState();
    expect(state).toMatchObject({
      titlePage: { title: "" },
      pageStyle: DEFAULT_PAGE_STYLE,
      file: null,
      saved: null,
    });
    expect(state.id).not.toBe(OTHER_ID);
    expect(screenplay.status()).toBe("none");

    screenplay.type("Gió");
    await screenplay.save();
    expect(screenplay.document(PATH).id).toBe(state.id);
    expect(screenplay.files.get(OTHER_PATH)).toBe(fileWith("Bão"));
  });

  test("replaces a screenplay without text that was never saved without a question", async () => {
    const screenplay = open();
    expect(await screenplay.startNew()).toBe(true);
    expect(screenplay.ask).not.toHaveBeenCalled();
  });
});

describe.each(["startNew", "openFile"] as const)(
  "unsaved changes at %s",
  (way) => {
    /** With changes in PATH that are not saved, and OTHER_PATH to open. */
    async function withChanges() {
      const screenplay = open();
      screenplay.files.set(OTHER_PATH, fileWith("Bão"));
      screenplay.type("Mưa");
      await screenplay.save();
      screenplay.type("Mưa to");
      const before = screenplay.documentFile.state.getState();
      const expectNoChange = () => {
        expect(screenplay.documentFile.state.getState()).toEqual(before);
        expect(screenplay.editor.load).not.toHaveBeenCalled();
        expect(screenplay.text()).toBe("Mưa to");
      };
      return { screenplay, before, expectNoChange };
    }
    const newText = way === "startNew" ? "" : "Bão";

    test("Cancel changes nothing", async () => {
      const { screenplay, expectNoChange } = await withChanges();
      expect(await screenplay[way]()).toBe(false);
      expect(screenplay.ask.mock.calls).toEqual([
        [{ name: "Mưa Đêm ở Huế", isExpected: true }],
      ]);
      expectNoChange();
      expect(screenplay.textIn(PATH)).toBe("Mưa");
    });

    test("Don't save goes on and leaves the file as it was", async () => {
      const { screenplay } = await withChanges();
      screenplay.ask.mockResolvedValueOnce("dontSave");
      expect(await screenplay[way]()).toBe(true);
      expect(screenplay.ask).toHaveBeenCalledTimes(1);
      expect(screenplay.text()).toBe(newText);
      expect(screenplay.textIn(PATH)).toBe("Mưa");
    });

    test("Save writes the changes first, then goes on", async () => {
      const { screenplay } = await withChanges();
      screenplay.ask.mockResolvedValueOnce("save");
      screenplay.editor.load.mockImplementationOnce((elements) => {
        expect(screenplay.textIn(PATH)).toBe("Mưa to");
        const text = elements[0]?.content[0]?.text ?? "";
        screenplay.type(text);
        return new TypedText(text);
      });
      expect(await screenplay[way]()).toBe(true);
      expect(screenplay.text()).toBe(newText);
      expect(screenplay.ask).toHaveBeenCalledTimes(1);
    });

    test("a save that fails keeps the screenplay", async () => {
      const { screenplay } = await withChanges();
      screenplay.ask.mockResolvedValueOnce("save");
      screenplay.fileStore.write.mockResolvedValueOnce({
        status: "failed",
        reason: "diskFull",
      });
      expect(await screenplay[way]()).toBe(false);
      expect(screenplay.editor.load).not.toHaveBeenCalled();
      expect(screenplay.problem()?.reason).toBe("diskFull");
      expect(screenplay.file()?.path).toBe(PATH);
      expect(screenplay.status()).toBe("unsaved");
      // Nothing is stuck.
      await screenplay.save();
      expect(screenplay.textIn(PATH)).toBe("Mưa to");
      expect(await screenplay[way]()).toBe(true);
    });

    test("a save that finds another change outside keeps the screenplay", async () => {
      const { screenplay } = await withChanges();
      screenplay.files.set(PATH, "của người khác");
      screenplay.ask.mockResolvedValueOnce("save");
      expect(await screenplay[way]()).toBe(false);
      expect(screenplay.files.get(PATH)).toBe("của người khác");
      expect(screenplay.text()).toBe("Mưa to");
    });

    test("without a file, Save asks for a place, and canceling that keeps the screenplay", async () => {
      const screenplay = open();
      screenplay.files.set(OTHER_PATH, fileWith("Bão"));
      screenplay.type("Gió");
      screenplay.ask.mockResolvedValue("save");
      screenplay.chooseSavePath.mockResolvedValueOnce(null);
      expect(await screenplay[way]()).toBe(false);
      expect(screenplay.ask).toHaveBeenCalledWith({
        name: "Chưa đặt tên",
        isExpected: true,
      });
      expect(screenplay.text()).toBe("Gió");

      expect(await screenplay[way]()).toBe(true);
      expect(screenplay.textIn(PATH)).toBe("Gió");
      expect(screenplay.text()).toBe(newText);
    });

    test("text typed after the answer is asked about again", async () => {
      const { screenplay } = await withChanges();
      screenplay.ask.mockImplementationOnce(() => {
        screenplay.editor.waitUntilFree.mockImplementationOnce(() => {
          screenplay.type("Mưa rất to");
          return Promise.resolve();
        });
        return Promise.resolve("dontSave");
      });
      expect(await screenplay[way]()).toBe(false);
      expect(screenplay.ask).toHaveBeenCalledTimes(2);
      expect(screenplay.text()).toBe("Mưa rất to");
    });

    test("the word being composed counts", async () => {
      const { screenplay } = await withChanges();
      await screenplay.save();
      screenplay.editor.endWord.mockImplementation(() => {
        screenplay.type("Mưa to ở Huế");
        return Promise.resolve();
      });
      screenplay.ask.mockResolvedValueOnce("save");
      expect(await screenplay[way]()).toBe(true);
      expect(screenplay.textIn(PATH)).toBe("Mưa to ở Huế");
    });

    test.each([
      ["succeeds", { status: "saved", hash: "x" }, 0],
      ["fails", { status: "failed", reason: "locked" }, 1],
    ] as const)(
      "waits for a running save that %s before it decides",
      async (_name, result, questions) => {
        const { screenplay } = await withChanges();
        const write = later<WriteResult>();
        screenplay.fileStore.write.mockReturnValueOnce(write.promise);
        const save = screenplay.save();
        const replaced = screenplay[way]();
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(screenplay.ask).not.toHaveBeenCalled();
        expect(screenplay.editor.load).not.toHaveBeenCalled();

        write.finish(result);
        await save;
        expect(await replaced).toBe(questions === 0);
        expect(screenplay.ask).toHaveBeenCalledTimes(questions);
        // The end of the old save says nothing about the new screenplay.
        if (questions === 0) {
          expect(screenplay.file()?.path).toBe(
            way === "startNew" ? undefined : OTHER_PATH,
          );
        }
      },
    );

    test("a save that starts during the question is waited for too", async () => {
      const { screenplay } = await withChanges();
      const write = later<WriteResult>();
      let save: Promise<boolean> | undefined;
      screenplay.ask.mockImplementationOnce(() => {
        screenplay.fileStore.write.mockReturnValueOnce(write.promise);
        save = screenplay.save();
        return Promise.resolve("dontSave");
      });
      const replaced = screenplay[way]();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(screenplay.editor.load).not.toHaveBeenCalled();
      write.finish({ status: "saved", hash: "x" });
      await save;
      expect(await replaced).toBe(true);
      expect(screenplay.file()?.path).not.toBe(PATH);
    });
  },
);

test("saving onto the file that was chosen to open keeps what was saved", async () => {
  const screenplay = open();
  screenplay.files.set(OTHER_PATH, fileWith("Bão"));
  screenplay.type("Gió");
  screenplay.ask.mockResolvedValueOnce("save");
  screenplay.chooseSavePath.mockResolvedValueOnce(
    screenplay.placeAt(OTHER_PATH),
  );
  expect(await screenplay.openFile()).toBe(false);
  expect(screenplay.text()).toBe("Gió");
  expect(screenplay.textIn(OTHER_PATH)).toBe("Gió");
  expect(screenplay.status()).toBe("saved");
});

test("a file that changes during the question is opened as it is then", async () => {
  const screenplay = open();
  screenplay.files.set(OTHER_PATH, fileWith("Bão"));
  screenplay.type("Gió");
  screenplay.ask.mockImplementationOnce(() => {
    screenplay.files.set(OTHER_PATH, fileWith("Bão to"));
    return Promise.resolve("dontSave");
  });
  expect(await screenplay.openFile()).toBe(true);
  expect(screenplay.text()).toBe("Bão to");
  screenplay.type("Bão tan");
  await screenplay.save();
  expect(screenplay.problem()).toBeNull();
});

test("a file that was saved while it was being read is not opened with its old text", async () => {
  const screenplay = open();
  screenplay.files.set(OTHER_PATH, fileWith("Bão"));
  const old = await screenplay.memory.read(OTHER_PATH);
  const reading = later<typeof old>();
  const read = vi.fn<FileStore["read"]>((path) => screenplay.memory.read(path));
  read.mockReturnValueOnce(reading.promise);
  screenplay.fileStore.read = read;
  const opened = screenplay.openFile();
  await vi.waitFor(() => expect(read).toHaveBeenCalled());

  screenplay.type("Gió");
  screenplay.chooseSavePath.mockResolvedValueOnce(
    screenplay.placeAt(OTHER_PATH),
  );
  expect(await screenplay.saveAs()).toBe(true);
  reading.finish(old);
  expect(await opened).toBe(false);
  expect(screenplay.text()).toBe("Gió");
  expect(screenplay.status()).toBe("saved");
  await screenplay.save();
  expect(screenplay.problem()).toBeNull();
});

test.each(["answers", "fails"])(
  "a drive that %s too late does not hold up the next file, or replace it",
  async (end) => {
    const screenplay = open();
    screenplay.files.set(OTHER_PATH, fileWith("Bão"));
    screenplay.files.set(PATH, fileWith("Gió"));
    const found = await screenplay.memory.read(OTHER_PATH);
    let finish = () => {};
    const read = vi.fn<FileStore["read"]>((path) =>
      screenplay.memory.read(path),
    );
    read.mockReturnValueOnce(
      new Promise((resolve, reject) => {
        finish = () =>
          end === "answers" ? resolve(found) : reject(new Error("unavailable"));
      }),
    );
    screenplay.fileStore.read = read;
    const first = screenplay.openFile();
    await vi.waitFor(() => expect(read).toHaveBeenCalled());

    screenplay.chooseOpenPath.mockResolvedValueOnce(PATH);
    expect(await screenplay.openFile()).toBe(true);
    finish();
    expect(await first).toBe(false);
    expect(screenplay.text()).toBe("Gió");
    expect(screenplay.file()?.path).toBe(PATH);
    expect(screenplay.openProblem()).toBeNull();
  },
);

test("another New or Open during the question does nothing", async () => {
  const screenplay = open();
  screenplay.type("Gió");
  const answer = later<"dontSave">();
  screenplay.ask.mockReturnValueOnce(answer.promise);
  const first = screenplay.startNew();
  await vi.waitFor(() => expect(screenplay.ask).toHaveBeenCalled());
  expect(await screenplay.openFile()).toBe(false);
  expect(screenplay.chooseOpenPath).not.toHaveBeenCalled();
  answer.finish("dontSave");
  expect(await first).toBe(true);
});
