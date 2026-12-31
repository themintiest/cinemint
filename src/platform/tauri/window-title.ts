import { getCurrentWindow } from "@tauri-apps/api/window";

export function setWindowTitle(title: string): Promise<void> {
  return getCurrentWindow().setTitle(title);
}
