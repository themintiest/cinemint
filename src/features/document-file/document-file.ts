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
  file: { path: string; name: string; hash: string } | null;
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

  /** Runs one write at a time, in the order of the calls. */
  function inTurn(write: () => Promise<void>): Promise<void> {
    lastWrite = lastWrite.then(write);
    return lastWrite;
  }

  /** Never rejects: whatever goes wrong, the writer must hear of it. */
  async function write(
    path: string,
    id: string,
    content: DocumentContent,
    writeText: (text: string) => Promise<WriteResult>,
  ): Promise<WriteResult> {
    const { titlePage, pageStyle } = state.getState();
    const name = screenplayName(path);
    let result: WriteResult;
    try {
      const { elements } = content;
      result = await writeText(
        toScrx({
          id,
          schemaVersion: SCHEMA_VERSION,
          titlePage,
          pageStyle,
          elements,
        }),
      );
    } catch (error) {
      console.error(error);
      result = { status: "failed", reason: "unavailable" };
    }

    if (result.status === "saved") {
      const { hash } = result;
      state.setState({
        id,
        file: { path, name, hash },
        saved: content,
        problem: null,
      });
    } else {
      state.setState({ problem: { name, reason: problemReason(result) } });
    }
    return result;
  }

  async function save(readContent: ReadDocumentContent, names: SaveNames) {
    // The write in progress can be the first one, which gives the file.
    await lastWrite;
    if (!state.getState().file) return saveAs(readContent, names);

    return inTurn(async () => {
      const { file, id } = state.getState();
      if (!file) return;
      const result = await write(file.path, id, readContent(), (text) =>
        fileStore.write(file.path, text, file.hash),
      );
      const fileMayDiffer =
        result.status === "conflict" ||
        (result.status === "failed" && result.reason === "unavailable");
      // Undoing to what was saved no longer brings back what is in the file.
      if (fileMayDiffer) state.setState({ saved: null });
    });
  }

  async function saveAs(readContent: ReadDocumentContent, names: SaveNames) {
    if (isChoosing) return;
    isChoosing = true;
    const { titlePage, file } = state.getState();
    const suggestedName =
      suggestedFileName(titlePage.title) || file?.name || names.untitled;
    let path: string | null;
    try {
      path = await chooseSavePath({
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
    if (path === null) return;

    const chosenPath = path;
    return inTurn(async () => {
      const { file, id } = state.getState();
      // A copy is a screenplay of its own. The first file is not a copy.
      const newDocumentId = file ? newId() : id;
      await write(chosenPath, newDocumentId, readContent(), async (text) => {
        const result = await fileStore.write(chosenPath, text, null);
        // The writer has confirmed in the dialog to replace this file.
        return result.status === "conflict" && result.actualHash !== null
          ? fileStore.write(chosenPath, text, result.actualHash)
          : result;
      });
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
