/** Reads and writes text, and knows nothing about what it means. */
export interface FileStore {
  read(path: string): Promise<{ content: string; hash: string }>;
  write(
    path: string,
    content: string,
    /** `null`: the file must not exist yet. */
    expectedHash: string | null,
  ): Promise<WriteResult>;
}

export type FailureReason =
  "noPermission" | "diskFull" | "locked" | "unavailable";

export type WriteResult =
  | { status: "saved"; hash: string }
  /** `null`: no file at this path. */
  | { status: "conflict"; actualHash: string | null }
  | { status: "failed"; reason: FailureReason };

export interface SavePathQuestion {
  /** With its extension. */
  suggestedName: string;
  /** What the dialog calls these files. */
  fileType: string;
  extension: string;
}

/**
 * Asks the writer where to save, and to confirm a file that exists. Gives the
 * exact path, or `null` when the writer cancels.
 */
export type ChooseSavePath = (
  question: SavePathQuestion,
) => Promise<string | null>;
