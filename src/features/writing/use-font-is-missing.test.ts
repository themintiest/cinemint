import { afterEach, expect, test, vi } from "vitest";

import { isInstalled } from "./use-font-is-missing";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("a font is installed when the webview can load it from this machine", async () => {
  const sources: string[] = [];
  vi.stubGlobal(
    "FontFace",
    class {
      constructor(
        _family: string,
        private source: string,
      ) {
        sources.push(source);
      }
      load() {
        return this.source === 'local("Courier New")'
          ? Promise.resolve(this)
          : Promise.reject(new Error("NetworkError"));
      }
    },
  );
  expect(await isInstalled("Courier New")).toBe(true);
  expect(await isInstalled("Courier Old")).toBe(false);
  expect(sources).toEqual(['local("Courier New")', 'local("Courier Old")']);
});
