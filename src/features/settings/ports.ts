/** Keeps the text of the settings file on this machine. */
export interface SettingsStore {
  read(): Promise<SettingsReadResult>;
  write(content: string): Promise<SettingsWriteResult>;
}

export type SettingsReadResult =
  | { status: "read"; content: string }
  | { status: "missing" }
  | { status: "failed" };

export type SettingsWriteResult = { status: "saved" } | { status: "failed" };
