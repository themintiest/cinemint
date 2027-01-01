import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { FIXED_SHORTCUTS } from "../core/shortcuts";
import { onWindowShortcut } from "./window-shortcut";

/** Stands for an element of the page, which these tests run without. */
class FakeElement extends EventTarget {
  constructor(private readonly isInPopup: boolean) {
    super();
  }
  closest() {
    return this.isInPopup ? this : null;
  }
}

beforeEach(() => vi.stubGlobal("Element", FakeElement));
afterEach(() => vi.unstubAllGlobals());

const NO_KEYS = {
  altKey: false,
  ctrlKey: false,
  isComposing: false,
  metaKey: false,
  repeat: false,
  shiftKey: false,
};

/** Presses a key that should open Settings, unless the test changes it. */
function press(
  platform: "windows" | "macos",
  event: Partial<KeyboardEvent>,
  isInPopup = false,
) {
  const target = new FakeElement(isInPopup);
  const run = vi.fn();
  const stop = onWindowShortcut(
    target as unknown as Window,
    FIXED_SHORTCUTS[platform].settings,
    run,
  );
  const keydown = Object.assign(new Event("keydown", { cancelable: true }), {
    key: ",",
    ...NO_KEYS,
    ...event,
  });
  target.dispatchEvent(keydown);
  stop();
  return { runs: run.mock.calls.length, isTaken: keydown.defaultPrevented };
}

test.each([
  ["windows", { ctrlKey: true }],
  ["macos", { metaKey: true }],
] as const)("the key for Settings on %s", (platform, event) => {
  expect(press(platform, event)).toEqual({ runs: 1, isTaken: true });
});

test.each([
  ["without a modifier", {}],
  ["with the key of macOS", { metaKey: true }],
  ["with Shift too", { ctrlKey: true, shiftKey: true }],
  ["with AltGr, which is Ctrl+Alt", { ctrlKey: true, altKey: true }],
  ["with another letter", { ctrlKey: true, key: "." }],
  ["while composing", { ctrlKey: true, isComposing: true }],
])("nothing happens %s", (_name, event) => {
  expect(press("windows", event)).toEqual({ runs: 0, isTaken: false });
});

test("an open menu or dialog, and a key held down, keep the key but do nothing", () => {
  const taken = { runs: 0, isTaken: true };
  expect(press("windows", { ctrlKey: true }, true)).toEqual(taken);
  expect(press("windows", { ctrlKey: true, repeat: true })).toEqual(taken);
});
