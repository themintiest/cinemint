import { invoke } from "@tauri-apps/api/core";

import type { SettingsStore } from "../../features/settings/ports";

/** The settings file in the app data folder; see src-tauri/src/settings.rs. */
export const tauriSettingsStore: SettingsStore = {
  async read() {
    try {
      const content = await invoke<string | null>("read_settings");
      return content === null
        ? { status: "missing" }
        : { status: "read", content };
    } catch {
      return { status: "failed" };
    }
  },
  async write(content) {
    try {
      await invoke("write_settings", { content });
      return { status: "saved" };
    } catch {
      return { status: "failed" };
    }
  },
};
