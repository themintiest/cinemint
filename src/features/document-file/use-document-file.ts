import { useStore } from "zustand";

import type { DocumentFile, DocumentFileState } from "./document-file";

export function useDocumentFile(documentFile: DocumentFile): DocumentFileState {
  return useStore(documentFile.state);
}
