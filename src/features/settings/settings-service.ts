import type { SettingsStore } from "./ports";
import {
  formatSettings,
  mergeChanges,
  parseSettings,
  type Settings,
  type SettingsChanges,
  type SystemDefaults,
  validSettings,
  withChanges,
} from "./settings-file";

export interface SettingsState {
  settings: Settings;
  /** False when the last change will be gone after a restart. */
  isStored: boolean;
}

export interface SettingsService {
  getState: () => SettingsState;
  /** Returns a function that ends the subscription. */
  subscribe: (listener: () => void) => () => void;
  /** Applies at once. Storing follows, and can fail. */
  change: (changes: SettingsChanges) => void;
}

/** Without a file that can be read, the app starts with the defaults. */
export async function openSettings(
  store: SettingsStore,
  defaults: SystemDefaults,
): Promise<SettingsService> {
  const file = await store.read();
  const stored = file.status === "read" ? parseSettings(file.content) : {};
  let state: SettingsState = {
    settings: validSettings(stored, defaults),
    isStored: true,
  };
  /** The changes that are not in the file yet. */
  let unstored: SettingsChanges = {};
  let writing = Promise.resolve();
  const listeners = new Set<() => void>();

  const setState = (next: SettingsState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    change(changes) {
      unstored = mergeChanges(unstored, changes);
      setState({ ...state, settings: mergeChanges(state.settings, changes) });
      // One at a time, so that the last change is the one that stays.
      writing = writing.then(async () => {
        const storing = unstored;
        // Another running copy of the app can change the file later, so what is
        // stored is not written again.
        unstored = {};
        const isStored = await storeChanges(
          store,
          storing,
          () => state.settings,
        );
        if (!isStored) unstored = mergeChanges(storing, unstored);
        setState({ ...state, isStored });
      });
    },
  };
}

/**
 * Adds the changes to what the file holds now. Values that were never chosen
 * stay out of it, and values that this version does not know stay in it.
 */
async function storeChanges(
  store: SettingsStore,
  changes: SettingsChanges,
  getCurrent: () => Settings,
): Promise<boolean> {
  const file = await store.read();
  // Writing now could remove settings that only cannot be read at the moment.
  if (file.status === "failed") return false;
  const stored = file.status === "read" ? parseSettings(file.content) : {};
  const result = await store.write(
    formatSettings(withChanges(stored, changes, getCurrent())),
  );
  return result.status === "saved";
}
