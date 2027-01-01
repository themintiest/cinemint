import type { FileStore } from "./ports";

/** A disk for tests: paths and the content of their files. */
export function createMemoryFileStore(files: Map<string, string>): FileStore {
  // Nothing may rely on the form of a hash, so the content can be its own.
  const hashOf = (path: string) => {
    const content = files.get(path);
    return content === undefined ? null : `hash of ${content}`;
  };
  return {
    read(path) {
      const content = files.get(path);
      const hash = hashOf(path);
      return content === undefined || hash === null
        ? Promise.reject(new Error("unavailable"))
        : Promise.resolve({ content, hash });
    },
    write(path, content, expectedHash) {
      const actualHash = hashOf(path);
      if (actualHash !== expectedHash) {
        return Promise.resolve({ status: "conflict", actualHash });
      }
      files.set(path, content);
      return Promise.resolve({ status: "saved", hash: `hash of ${content}` });
    },
  };
}
