import type { SettingsStore } from "./ports";

/** For tests. */
export function inMemorySettingsStore(content?: string): SettingsStore {
  return {
    read: () =>
      Promise.resolve(
        content === undefined
          ? { status: "missing" }
          : { status: "read", content },
      ),
    write(next) {
      content = next;
      return Promise.resolve({ status: "saved" });
    },
  };
}
