import { describeFileStore } from "./file-store-contract";
import { createMemoryFileStore } from "./memory-file-store";

describeFileStore("the file store in memory", () => {
  const files = new Map<string, string>();
  return Promise.resolve({
    store: createMemoryFileStore(files),
    path: (name) => name,
    put: (name, content) => Promise.resolve(void files.set(name, content)),
    get: (name) => Promise.resolve(files.get(name) ?? null),
    remove: (name) => Promise.resolve(void files.delete(name)),
    names: () => Promise.resolve([...files.keys()]),
  });
});
