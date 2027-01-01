import {
  createDocumentFile,
  type DocumentFile,
} from "../features/document-file";
import { openSettings, type SettingsService } from "../features/settings";
import {
  chooseOpenPath,
  chooseSavePath,
  fileStore,
  isSameFile,
} from "../platform/tauri/file-store";
import { tauriSettingsStore } from "../platform/tauri/settings-store";
import { setWindowTitle } from "../platform/tauri/window-title";
import type { Language } from "../shared/i18n/i18n";

/** What the interface needs from the features and the system. */
export interface AppServices {
  documentFile: DocumentFile;
  settings: SettingsService;
  setWindowTitle: (title: string) => Promise<void>;
}

/** Connects the features to the system. */
export async function createAppServices(
  systemLanguage: Language,
): Promise<AppServices> {
  return {
    documentFile: createDocumentFile({
      fileStore,
      chooseOpenPath,
      chooseSavePath,
      isSameFile,
    }),
    settings: await openSettings(tauriSettingsStore, {
      language: systemLanguage,
    }),
    setWindowTitle,
  };
}
