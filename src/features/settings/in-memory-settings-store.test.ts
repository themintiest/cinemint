import { inMemorySettingsStore } from "./in-memory-settings-store";
import { testSettingsStore } from "./settings-store-contract";

testSettingsStore("the store in memory", inMemorySettingsStore);
