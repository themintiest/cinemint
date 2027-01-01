import { invoke } from "@tauri-apps/api/core";

import type {
  ChooseOpenPath,
  ChooseSavePath,
  FileStore,
  IsSameFile,
  ReadFailureReason,
  SavePlace,
  WriteResult,
} from "../../features/document-file/ports";

// The commands are in src-tauri/src/commands.rs.

export const fileStore: FileStore = {
  read: (path) =>
    invoke<{ content: string; hash: string }>("read_text_file", { path }).catch(
      (reason: ReadFailureReason) => {
        throw new Error(reason);
      },
    ),
  write: (path, content, expectedHash) =>
    invoke<WriteResult>("write_text_file", { path, content, expectedHash }),
};

export const chooseOpenPath: ChooseOpenPath = ({ fileType, extension }) =>
  invoke<string | null>("choose_open_path", { fileType, extension });

export const chooseSavePath: ChooseSavePath = ({
  suggestedName,
  fileType,
  extension,
}) =>
  invoke<SavePlace | null>("choose_save_path", {
    suggestedName,
    fileType,
    extension,
  });

export const isSameFile: IsSameFile = (path, other) =>
  invoke<boolean>("is_same_file", { path, other });
