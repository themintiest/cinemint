/** Reads and writes text, and knows nothing about what it means. */
export interface FileStore {
  /** Rejects with a `ReadFailureReason` as the message of the error. */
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

/** `notText`: the file can be read, but does not hold text. */
export type ReadFailureReason = Exclude<FailureReason, "diskFull"> | "notText";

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

export interface OpenPathQuestion {
  /** What the dialog calls these files. */
  fileType: string;
  extension: string;
}

/**
 * Asks the writer which file to open. Gives its path exactly as the system
 * does, or `null` when the writer cancels.
 */
export type ChooseOpenPath = (
  question: OpenPathQuestion,
) => Promise<string | null>;

export interface SavePlace {
  /** Exactly as the system gives it. */
  path: string;
  /** The file that the writer agreed to replace. `null` when there was none. */
  hash: string | null;
}

/**
 * Asks the writer where to save, and to confirm a file that exists. Gives
 * `null` when the writer cancels.
 */
export type ChooseSavePath = (
  question: SavePathQuestion,
) => Promise<SavePlace | null>;

/**
 * Whether two paths are the same file, however they are written, such as in
 * another letter case. Also answers for a file that is gone.
 */
export type IsSameFile = (path: string, other: string) => Promise<boolean>;
