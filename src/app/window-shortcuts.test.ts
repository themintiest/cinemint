import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { listenForShortcuts } from "./window-shortcuts";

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

function press(
  keys: Partial<KeyboardEvent>,
  { platform = "windows" as const, isInPopup = false } = {},
) {
  const target = new FakeElement(isInPopup);
  const run = vi.fn();
  const stop = listenForShortcuts(target, platform, ["save", "saveAs"], run);
  const event = Object.assign(new Event("keydown", { cancelable: true }), {
    altKey: false,
    code: "",
    ctrlKey: false,
    metaKey: false,
    repeat: false,
    shiftKey: false,
    ...keys,
  });
  target.dispatchEvent(event);
  stop();
  return { ran: run.mock.calls.flat() as string[], event, target, run };
}

test.each([
  [{ key: "s", ctrlKey: true }, "save"],
  [{ key: "S", ctrlKey: true, shiftKey: true }, "saveAs"],
  [{ key: "F12" }, "saveAs"],
  // The letter being composed is not touched.
  [{ key: "s", ctrlKey: true, isComposing: true }, "save"],
])("%j runs %s and keeps the key from the webview", (keys, command) => {
  const { ran, event } = press(keys);
  expect(ran).toEqual([command]);
  expect(event.defaultPrevented).toBe(true);
});

test("another key is left alone", () => {
  const { ran, event } = press({ key: "s" });
  expect(ran).toEqual([]);
  expect(event.defaultPrevented).toBe(false);
});

test.each([
  ["held down", { repeat: true }, false],
  ["in an open menu", {}, true],
])("%s, the key does nothing", (_name, keys, isInPopup) => {
  const { ran, event } = press(
    { key: "s", ctrlKey: true, ...keys },
    { isInPopup },
  );
  expect(ran).toEqual([]);
  expect(event.defaultPrevented).toBe(true);
});

test("nothing runs after it stops", () => {
  const { target, run } = press({ key: "F12" });
  target.dispatchEvent(Object.assign(new Event("keydown"), { key: "F12" }));
  expect(run).toHaveBeenCalledTimes(1);
});
