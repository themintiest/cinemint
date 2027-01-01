import { createStore, type StoreApi } from "zustand/vanilla";

import { newId } from "../../core/new-id";
import { DEFAULT_PAGE_STYLE, type PageStyle } from "../../core/page-style";
import {
  BLANK_TITLE_PAGE,
  SCHEMA_VERSION,
  type ScreenplayElement,
  type TitlePage,
} from "../../core/screenplay";
import { suggestedFileName } from "../../core/suggested-file-name";
import type {
  ChooseSavePath,
  FailureReason,
  FileStore,
  IsSameFile,
  SavePlace,
  WriteResult,
} from "./ports";
import { screenplayName } from "./screenplay-name";
import { SCRX_EXTENSION, toScrx } from "./scrx";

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
   * What the last write put in the file. `null` after a write that failed,
   * because the file can then hold anything, or be gone.
   */
  saved: DocumentContent | null;
  /** Why the last save failed, until one succeeds or the writer closes it. */
  problem: SaveProblem | null;
}

/** The translated names that the dialog of the system needs. */
export interface SaveNames {
  untitled: string;
  fileType: string;
}

/** Called at the moment of writing, so that the file gets the latest text. */
export type ReadDocumentContent = () => DocumentContent;

export interface DocumentFile {
  state: Pick<
    StoreApi<DocumentFileState>,
    "getInitialState" | "getState" | "subscribe"
  >;
  save(readContent: ReadDocumentContent, names: SaveNames): Promise<void>;
  saveAs(readContent: ReadDocumentContent, names: SaveNames): Promise<void>;
  closeProblem(): void;
}

interface DocumentFilePorts {
  fileStore: FileStore;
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
  chooseSavePath,
  isSameFile,
}: DocumentFilePorts): DocumentFile {
  const state = createStore<DocumentFileState>(() => ({
    id: newId(),
    titlePage: BLANK_TITLE_PAGE,
    pageStyle: DEFAULT_PAGE_STYLE,
    file: null,
    saved: null,
    problem: null,
  }));

  let lastWrite = Promise.resolve();
  let isChoosing = false;
  /**
   * What failed writes to the open file tried to write. On a network drive, a
   * write can succeed although its answer never arrives.
   */
  const attempts = new Set<string>();

  /** Runs one write at a time, in the order of the calls. */
  function inTurn(write: () => Promise<void>): Promise<void> {
    lastWrite = lastWrite.then(write);
    return lastWrite;
  }

  /**
   * The only way to write a file, for Save and Save As. Never rejects: whatever
   * goes wrong, the writer must hear of it.
   */
  async function write(
    { path, id, expectedHash, confirmedHash, isOpenFile }: WriteTarget,
    readContent: ReadDocumentContent,
  ): Promise<void> {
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
        return;
      }
    } catch (error) {
      console.error(error);
      result = { status: "failed", reason: "unavailable" };
    }
    report(path, problemReason(result));
    // Nobody knows now what the file holds. Another file is not our concern.
    if (isOpenFile) state.setState({ saved: null });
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
      if (!file) return;
      const { path, hash: expectedHash } = file;
      await write({ path, id, expectedHash, isOpenFile: true }, readContent);
    });
  }

  async function saveAs(readContent: ReadDocumentContent, names: SaveNames) {
    if (isChoosing) return;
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
      return;
    } finally {
      isChoosing = false;
    }
    if (!chosen) return;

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
        return;
      }
      await write(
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

  return {
    state,
    save,
    saveAs,
    closeProblem: () => state.setState({ problem: null }),
  };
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
