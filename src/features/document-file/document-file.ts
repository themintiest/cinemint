import { createStore, type StoreApi } from "zustand/vanilla";

import { newId } from "../../core/new-id";
import { DEFAULT_PAGE_STYLE, type PageStyle } from "../../core/page-style";
import {
  BLANK_TITLE_PAGE,
  blankElements,
  SCHEMA_VERSION,
  type ScreenplayDocument,
  type ScreenplayElement,
  type TitlePage,
} from "../../core/screenplay";
import { suggestedFileName } from "../../core/suggested-file-name";
import type {
  ChooseOpenPath,
  ChooseSavePath,
  FailureReason,
  FileStore,
  IsSameFile,
  ReadFailureReason,
  SavePlace,
  WriteResult,
} from "./ports";
import { screenplayName } from "./screenplay-name";
import { fromScrx, SCRX_EXTENSION, toScrx } from "./scrx";

/** What the writer has typed, at one moment. */
export interface DocumentContent {
  readonly elements: readonly ScreenplayElement[];
  readonly hasText: boolean;
  equals(other: DocumentContent): boolean;
}

export interface SaveProblem {
  /** The name of the screenplay that could not be written. */
  name: string;
  reason: "changedOutside" | "missing" | FailureReason;
}

export interface OpenProblem {
  /** The name of the screenplay that could not be opened. */
  name: string;
  reason: "newerVersion" | "damaged" | Exclude<ReadFailureReason, "notText">;
}

export interface DocumentFileState {
  /** The document ID in the file. */
  id: string;
  titlePage: Readonly<TitlePage>;
  pageStyle: Readonly<PageStyle>;
  /** `null` before the first save. */
  file: {
    path: string;
    name: string;
    hash: string;
  } | null;
  /**
   * What the file holds, from opening it or from the last write. `null` after a
   * write that failed, because the file can then hold anything, or be gone.
   */
  saved: DocumentContent | null;
  /** Why the last save failed, until one succeeds or the writer closes it. */
  problem: SaveProblem | null;
  /** Why the last file did not open, until one does or the writer closes it. */
  openProblem: OpenProblem | null;
}

/** The translated names that the dialog of the system needs. */
export interface SaveNames {
  untitled: string;
  fileType: string;
}

/** Called at the moment of writing, so that the file gets the latest text. */
export type ReadDocumentContent = () => DocumentContent;

/** The editor, as far as replacing its screenplay needs it. */
export interface ScreenplayEditor {
  read: ReadDocumentContent;
  /** Ends a word that is being composed. Only at once after a command. */
  endWord(): Promise<void>;
  /**
   * Waits until nothing keeps the page from being replaced, such as a word that
   * is being composed. After a wait the writer can be typing again, and nothing
   * may cut that word short.
   */
  waitUntilFree(): Promise<void>;
  /**
   * Replaces everything in the editor, also the undo steps, or throws and
   * changes nothing. Gives the new content as the editor holds it.
   */
  load(
    elements: readonly ScreenplayElement[],
    pageStyle: Readonly<PageStyle>,
  ): DocumentContent;
}

export type UnsavedChangesAnswer = "save" | "dontSave" | "cancel";

export interface UnsavedChangesQuestion {
  /** The name of the screenplay with the changes. */
  name: string;
  /**
   * False when the question comes late. The writer can be typing again then,
   * and the next key must not answer it.
   */
  isExpected: boolean;
}

export type AskAboutUnsavedChanges = (
  question: UnsavedChangesQuestion,
) => Promise<UnsavedChangesAnswer>;

/** After a command, the writer waits about this long before typing again. */
const EXPECTED_WITHIN_MS = 500;

export interface DocumentFile {
  state: Pick<
    StoreApi<DocumentFileState>,
    "getInitialState" | "getState" | "subscribe"
  >;
  /** Says whether the content was written. */
  save(readContent: ReadDocumentContent, names: SaveNames): Promise<boolean>;
  saveAs(readContent: ReadDocumentContent, names: SaveNames): Promise<boolean>;
  /** Starts a blank screenplay. Says whether it replaced the open one. */
  startNew(
    editor: ScreenplayEditor,
    ask: AskAboutUnsavedChanges,
    names: SaveNames,
  ): Promise<boolean>;
  /** Opens a file of the writer's choice. Says whether it did. */
  open(
    editor: ScreenplayEditor,
    ask: AskAboutUnsavedChanges,
    names: SaveNames,
  ): Promise<boolean>;
  closeProblem(): void;
  closeOpenProblem(): void;
}

interface DocumentFilePorts {
  fileStore: FileStore;
  chooseOpenPath: ChooseOpenPath;
  chooseSavePath: ChooseSavePath;
  isSameFile: IsSameFile;
}

interface WriteTarget {
  path: string;
  /** The document ID to write. */
  id: string;
  /** `null` for a new file. */
  expectedHash: string | null;
  /** What else the writer agreed to replace. `null`: no file was there. */
  confirmedHash?: string | null;
  isOpenFile: boolean;
}

/** The open screenplay as a file. Every write to a file goes through here. */
export function createDocumentFile({
  fileStore,
  chooseOpenPath,
  chooseSavePath,
  isSameFile,
}: DocumentFilePorts): DocumentFile {
  const { id, titlePage, pageStyle } = blankScreenplay();
  const state = createStore<DocumentFileState>(() => ({
    id,
    titlePage,
    pageStyle,
    file: null,
    saved: null,
    problem: null,
    openProblem: null,
  }));

  let lastWrite: Promise<unknown> = Promise.resolve();
  /** Saves that have not ended, including those waiting for an answer. */
  const runningSaves = new Set<Promise<boolean>>();
  /** A dialog of the system is open. */
  let isChoosing = false;
  let endedSaves = 0;
  /** The question about unsaved changes is open. */
  let isAsking = false;
  /** The last New or Open. It takes the place of one that still waits. */
  let lastLeave = 0;
  /**
   * What failed writes to the open file tried to write. On a network drive, a
   * write can succeed although its answer never arrives.
   */
  const attempts = new Set<string>();

  /** Runs one write at a time, in the order of the calls. */
  function inTurn(write: () => Promise<boolean>): Promise<boolean> {
    const result = lastWrite.then(write);
    lastWrite = result;
    return result;
  }

  /** Lets New and Open wait for this save. */
  function track(save: Promise<boolean>): Promise<boolean> {
    runningSaves.add(save);
    const end = () => {
      runningSaves.delete(save);
      endedSaves += 1;
    };
    save.then(end, end);
    return save;
  }

  /**
   * The only way to write a file, for Save and Save As. Never rejects: whatever
   * goes wrong, the writer must hear of it.
   */
  async function write(
    { path, id, expectedHash, confirmedHash, isOpenFile }: WriteTarget,
    readContent: ReadDocumentContent,
  ): Promise<boolean> {
    const { titlePage, pageStyle } = state.getState();
    let result: WriteResult;
    try {
      const content = readContent();
      const text = toScrx({
        id,
        schemaVersion: SCHEMA_VERSION,
        titlePage,
        pageStyle,
        elements: content.elements,
      });
      if (isOpenFile) attempts.add(text);
      result = await fileStore.write(path, text, expectedHash);
      if (result.status === "conflict") {
        const { actualHash } = result;
        const mayReplace =
          actualHash === confirmedHash ||
          (isOpenFile && (await isOwnAttempt(path, actualHash)));
        if (mayReplace) result = await fileStore.write(path, text, actualHash);
      }
      if (result.status === "saved") {
        attempts.clear();
        const file = { path, name: screenplayName(path), hash: result.hash };
        state.setState({ id, file, saved: content, problem: null });
        return true;
      }
    } catch (error) {
      console.error(error);
      result = { status: "failed", reason: "unavailable" };
    }
    report(path, problemReason(result));
    // Nobody knows now what the file holds. Another file is not our concern.
    if (isOpenFile) state.setState({ saved: null });
    return false;
  }

  function report(path: string, reason: SaveProblem["reason"]) {
    state.setState({ problem: { name: screenplayName(path), reason } });
  }

  /** Whether the file holds what an earlier write left there. */
  async function isOwnAttempt(path: string, hash: string | null) {
    if (hash === null) return false;
    try {
      const found = await fileStore.read(path);
      return found.hash === hash && attempts.has(found.content);
    } catch {
      return false;
    }
  }

  async function save(readContent: ReadDocumentContent, names: SaveNames) {
    // The write in progress can be the first one, which gives the file.
    await lastWrite;
    if (!state.getState().file) return saveAs(readContent, names);

    return inTurn(async () => {
      const { file, id } = state.getState();
      if (!file) return false;
      const { path, hash: expectedHash } = file;
      return write({ path, id, expectedHash, isOpenFile: true }, readContent);
    });
  }

  async function saveAs(readContent: ReadDocumentContent, names: SaveNames) {
    if (isChoosing) return false;
    isChoosing = true;
    const { titlePage, file } = state.getState();
    const suggestedName =
      suggestedFileName(titlePage.title) || file?.name || names.untitled;
    let chosen: SavePlace | null;
    try {
      chosen = await chooseSavePath({
        suggestedName: `${suggestedName}.${SCRX_EXTENSION}`,
        fileType: names.fileType,
        extension: SCRX_EXTENSION,
      });
    } catch (error) {
      console.error(error);
      state.setState({
        problem: { name: suggestedName, reason: "unavailable" },
      });
      return false;
    } finally {
      isChoosing = false;
    }
    if (!chosen) return false;

    // The writer agreed to replace what was there in the dialog, and no more.
    const { path, hash: confirmedHash } = chosen;
    return inTurn(async () => {
      const { file, id } = state.getState();
      let isOpenFile: boolean;
      try {
        isOpenFile = file !== null && (await isSameFile(file.path, path));
      } catch (error) {
        console.error(error);
        report(path, "unavailable");
        return false;
      }
      return write(
        file && isOpenFile
          ? {
              path: file.path,
              id,
              expectedHash: file.hash,
              confirmedHash,
              isOpenFile,
            }
          : {
              path,
              // A copy is a screenplay of its own. The first file is no copy.
              id: file ? newId() : id,
              expectedHash: null,
              confirmedHash,
              isOpenFile,
            },
        readContent,
      );
    });
  }

  /**
   * Replaces the open screenplay, but never with unsaved changes that the
   * writer did not give up. `prepare` gets everything that takes time, and
   * gives nothing when the open screenplay has to stay. `replace` must do its
   * work at once. Says whether it ran.
   */
  async function leave<T>(
    editor: ScreenplayEditor,
    ask: AskAboutUnsavedChanges,
    names: SaveNames,
    prepare: () => Promise<T | null>,
    replace: (prepared: T) => void,
  ): Promise<boolean> {
    const leaving = lastLeave;
    const startedAt = performance.now();
    let givenUp: DocumentContent | null = null;
    for (;;) {
      const savesBefore = endedSaves;
      const prepared = await prepare();
      if (prepared === null) return false;
      await editor.waitUntilFree();
      if (leaving !== lastLeave) return false;
      // A save can also have changed the file while it was being read.
      if (runningSaves.size > 0 || endedSaves !== savesBefore) {
        await Promise.allSettled(runningSaves);
        continue;
      }

      // Nothing waits between this look at the content and its replacement, so
      // the writer cannot type and no save can start in between.
      const content = editor.read();
      const { file } = state.getState();
      if (
        saveStatus(state.getState(), content) !== "unsaved" ||
        givenUp?.equals(content)
      ) {
        replace(prepared);
        return true;
      }

      isAsking = true;
      const answer = await ask({
        name: file?.name ?? names.untitled,
        isExpected: performance.now() - startedAt < EXPECTED_WITHIN_MS,
      }).finally(() => {
        isAsking = false;
      });
      if (answer === "cancel") return false;
      if (answer === "dontSave") givenUp = content;
      else if (!(await track(save(editor.read, names)))) return false;
      // Time has passed: the file to open can be another one now, even the one
      // that was just saved.
    }
  }

  /**
   * Starts a New or Open, unless a dialog is open. One that still waits, such as
   * for a drive that does not answer, is given up.
   */
  async function startLeaving(run: () => Promise<boolean>): Promise<boolean> {
    if (isAsking || isChoosing) return false;
    lastLeave += 1;
    return run();
  }

  /** Changes the editor and everything that is known about the file together. */
  function replaceWith(
    editor: ScreenplayEditor,
    { id, titlePage, pageStyle, elements }: ScreenplayDocument,
    file: DocumentFileState["file"],
  ) {
    // First, because it changes nothing when it fails.
    const content = editor.load(elements, pageStyle);
    attempts.clear();
    state.setState({
      id,
      titlePage,
      pageStyle,
      file,
      saved: file && content,
      problem: null,
      openProblem: null,
    });
  }

  function startNew(
    editor: ScreenplayEditor,
    ask: AskAboutUnsavedChanges,
    names: SaveNames,
  ) {
    return startLeaving(async () => {
      await editor.endWord();
      return leave(
        editor,
        ask,
        names,
        () => Promise.resolve(blankScreenplay()),
        (blank) => replaceWith(editor, blank, null),
      );
    });
  }

  function open(
    editor: ScreenplayEditor,
    ask: AskAboutUnsavedChanges,
    names: SaveNames,
  ) {
    return startLeaving(async () => {
      const leaving = lastLeave;
      state.setState({ openProblem: null });
      let name = names.untitled;
      try {
        const path = await choosePathToOpen(editor, names);
        if (path === null) return false;
        name = screenplayName(path);
        return await leave(
          editor,
          ask,
          names,
          () => readScreenplay(path, leaving),
          ({ document, hash }) =>
            replaceWith(editor, document, { path, name, hash }),
        );
      } catch (error) {
        console.error(error);
        if (leaving === lastLeave) reportOpening(name, "unavailable");
        return false;
      }
    });
  }

  async function choosePathToOpen(editor: ScreenplayEditor, names: SaveNames) {
    isChoosing = true;
    try {
      // The dialog takes the focus, which would cut a word short.
      await editor.endWord();
      return await chooseOpenPath({
        fileType: names.fileType,
        extension: SCRX_EXTENSION,
      });
    } finally {
      isChoosing = false;
    }
  }

  /** Gives nothing when the file is already open or cannot be opened. */
  async function readScreenplay(path: string, leaving: number) {
    const { file } = state.getState();
    if (file && (await isSameFile(file.path, path))) return null;

    const name = screenplayName(path);
    let found: { content: string; hash: string };
    try {
      found = await fileStore.read(path);
    } catch (error) {
      if (leaving === lastLeave) reportOpening(name, readProblemReason(error));
      return null;
    }
    // Nobody waits for this file any more.
    if (leaving !== lastLeave) return null;
    const result = fromScrx(found.content);
    if (result.status === "read") {
      return { document: result.document, hash: found.hash };
    }
    reportOpening(name, result.status);
    return null;
  }

  function reportOpening(name: string, reason: OpenProblem["reason"]) {
    state.setState({ openProblem: { name, reason } });
  }

  return {
    state,
    save: (readContent, names) => track(save(readContent, names)),
    saveAs: (readContent, names) => track(saveAs(readContent, names)),
    startNew,
    open,
    closeProblem: () => state.setState({ problem: null }),
    closeOpenProblem: () => state.setState({ openProblem: null }),
  };
}

function blankScreenplay(): ScreenplayDocument {
  return {
    id: newId(),
    schemaVersion: SCHEMA_VERSION,
    titlePage: BLANK_TITLE_PAGE,
    pageStyle: DEFAULT_PAGE_STYLE,
    elements: blankElements(),
  };
}

function readProblemReason(error: unknown): OpenProblem["reason"] {
  const reason = error instanceof Error ? error.message : "";
  switch (reason) {
    case "notText":
      return "damaged";
    case "noPermission":
    case "locked":
      return reason;
    default:
      return "unavailable";
  }
}

function problemReason(
  result: Exclude<WriteResult, { status: "saved" }>,
): SaveProblem["reason"] {
  if (result.status === "failed") return result.reason;
  return result.actualHash === null ? "missing" : "changedOutside";
}

export type SaveStatus = "none" | "saved" | "unsaved";

export function saveStatus(
  { file, saved }: Pick<DocumentFileState, "file" | "saved">,
  content: DocumentContent,
): SaveStatus {
  if (saved && content.equals(saved)) return "saved";
  return file || content.hasText ? "unsaved" : "none";
}
