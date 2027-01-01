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
    realPath: string;
    name: string;
    hash: string;
  } | null;
  /** What the file holds. `null` when it holds something else, or nothing. */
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
}

/** The open screenplay as a file. Every write to a file goes through here. */
export function createDocumentFile({
  fileStore,
  chooseSavePath,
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

  /** Never rejects: whatever goes wrong, the writer must hear of it. */
  async function write(
    { path, realPath }: Pick<SavePlace, "path" | "realPath">,
    id: string,
    readContent: ReadDocumentContent,
    writeText: (text: string) => Promise<WriteResult>,
  ): Promise<WriteResult> {
    const { titlePage, pageStyle } = state.getState();
    const name = screenplayName(path);
    try {
      const content = readContent();
      const text = toScrx({
        id,
        schemaVersion: SCHEMA_VERSION,
        titlePage,
        pageStyle,
        elements: content.elements,
      });
      const result = await writeText(text);
      if (result.status === "saved") {
        attempts.clear();
        const { hash } = result;
        state.setState({
          id,
          file: { path, realPath, name, hash },
          saved: content,
          problem: null,
        });
      } else {
        state.setState({ problem: { name, reason: problemReason(result) } });
      }
      return result;
    } catch (error) {
      console.error(error);
      const reason = "unavailable";
      state.setState({ problem: { name, reason } });
      return { status: "failed", reason };
    }
  }

  async function save(readContent: ReadDocumentContent, names: SaveNames) {
    // The write in progress can be the first one, which gives the file.
    await lastWrite;
    if (!state.getState().file) return saveAs(readContent, names);

    return inTurn(async () => {
      const { file, id } = state.getState();
      if (!file) return;
      const result = await write(file, id, readContent, async (text) => {
        attempts.add(text);
        const result = await fileStore.write(file.path, text, file.hash);
        if (result.status !== "conflict") return result;
        return (await isOwnAttempt(file.path, result.actualHash))
          ? fileStore.write(file.path, text, result.actualHash)
          : result;
      });
      if (fileMayDiffer(result)) state.setState({ saved: null });
    });
  }

  /** Whether the file holds what an earlier write left there. */
  async function isOwnAttempt(path: string, hash: string | null) {
    if (hash === null || attempts.size === 0) return false;
    try {
      const found = await fileStore.read(path);
      return found.hash === hash && attempts.has(found.content);
    } catch {
      return false;
    }
  }

  async function saveAs(readContent: ReadDocumentContent, names: SaveNames) {
    if (isChoosing) return;
    isChoosing = true;
    const { titlePage, file } = state.getState();
    const suggestedName =
      suggestedFileName(titlePage.title) || file?.name || names.untitled;
    let place: SavePlace | null;
    try {
      place = await chooseSavePath({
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
    if (!place) return;

    const chosen = place;
    return inTurn(async () => {
      const { file, id } = state.getState();
      // A copy is a screenplay of its own. The first file is not a copy.
      const newDocumentId = file ? newId() : id;
      const isOpenFile = file?.realPath === chosen.realPath;
      let hashOnDisk = file?.hash;
      const result = await write(
        chosen,
        newDocumentId,
        readContent,
        async (text) => {
          if (isOpenFile) attempts.add(text);
          const result = await fileStore.write(chosen.path, text, null);
          if (result.status !== "conflict" || result.actualHash === null) {
            return result;
          }
          hashOnDisk = result.actualHash;
          // The writer agreed to replace the file that was there in the dialog,
          // and no other. A save that was still running then may have changed it.
          const isConfirmed =
            hashOnDisk === chosen.hash ||
            (isOpenFile && hashOnDisk === file.hash);
          return isConfirmed
            ? fileStore.write(chosen.path, text, hashOnDisk)
            : result;
        },
      );
      if (
        result.status !== "saved" &&
        isOpenFile &&
        (fileMayDiffer(result) || hashOnDisk !== file.hash)
      ) {
        state.setState({ saved: null });
      }
    });
  }

  return {
    state,
    save,
    saveAs,
    closeProblem: () => state.setState({ problem: null }),
  };
}

/** Undoing to what was saved then no longer brings back what the file holds. */
function fileMayDiffer(result: WriteResult): boolean {
  return (
    result.status === "conflict" ||
    (result.status === "failed" && result.reason === "unavailable")
  );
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
