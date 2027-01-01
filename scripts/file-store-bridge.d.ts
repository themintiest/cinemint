import type { FileStoreFolder } from "../src/features/document-file/file-store-contract";

export interface FileStoreBridge {
  invoke(command: string, args: unknown): Promise<unknown>;
  /** Stands for the writer choosing this path in the dialog of the system. */
  choose(path: string): Promise<unknown>;
  /** An empty temporary folder. */
  createFolder(): Promise<Omit<FileStoreFolder, "store">>;
  removeFolders(): Promise<void>;
  stop(): void;
}

export function startFileStoreBridge(): FileStoreBridge;
