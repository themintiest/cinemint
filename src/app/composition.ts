import {
  createDocumentFile,
  type DocumentFile,
} from "../features/document-file";
import {
  chooseSavePath,
  fileStore,
  isSameFile,
} from "../platform/tauri/file-store";
import { setWindowTitle } from "../platform/tauri/window-title";

/** What the interface needs from the features and the system. */
export interface AppServices {
  documentFile: DocumentFile;
  setWindowTitle: (title: string) => Promise<void>;
}

/** Connects the features to the system. */
export function createAppServices(): AppServices {
  return {
    documentFile: createDocumentFile({ fileStore, chooseSavePath, isSameFile }),
    setWindowTitle,
  };
}
