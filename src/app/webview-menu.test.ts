import { afterEach, expect, test, vi } from "vitest";

import { turnOffWebviewMenu } from "./webview-menu";

/** Stands for an element of the page, which these tests run without. */
class FakeElement extends EventTarget {
  constructor(private readonly isInTextField: boolean) {
    super();
  }
  closest() {
    return this.isInTextField ? this : null;
  }
}

afterEach(() => vi.unstubAllGlobals());

test.each([
  ["in a text field", new FakeElement(true), true],
  ["beside the page", new FakeElement(false), false],
  ["without an element", new EventTarget(), false],
])("a right-click %s", (_name, target, opensMenu) => {
  vi.stubGlobal("Element", FakeElement);
  turnOffWebviewMenu(target);
  const event = new Event("contextmenu", { cancelable: true });
  expect(target.dispatchEvent(event)).toBe(opensMenu);
});
