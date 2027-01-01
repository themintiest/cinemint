import { expect, test } from "vitest";

import { ignoreHeldKey } from "./ignore-held-key";

/** Lists which of the events reach the page after the call. */
function reachesPage(
  events: [type: "keydown" | "keyup", repeat: boolean, key?: string][],
) {
  const window = new EventTarget();
  ignoreHeldKey(window as Window);
  let reached = false;
  window.addEventListener("keydown", () => (reached = true));
  return events.map(([type, repeat, key = "Enter"]) => {
    reached = false;
    const event = new Event(type, { cancelable: true });
    window.dispatchEvent(Object.assign(event, { repeat, key }));
    return reached && !event.defaultPrevented;
  });
}

test("repeats of the held key do not reach the page", () => {
  const held = ["keydown", true] as ["keydown", boolean];
  expect(reachesPage([held, held])).toEqual([false, false]);
});

test("the release of another key does not let the repeats through", () => {
  expect(
    reachesPage([
      ["keydown", true],
      ["keyup", false],
      ["keydown", true],
    ]),
  ).toEqual([false, false, false]);
});

test.each(["Shift", "Control", "Alt", "Meta"])(
  "pressing %s does not let the repeats through",
  (key) => {
    expect(
      reachesPage([
        ["keydown", false, key],
        ["keydown", true],
      ])[1],
    ).toBe(false);
  },
);

test("after the key is released, keys work again, also when held", () => {
  expect(
    reachesPage([
      ["keydown", true],
      ["keyup", false],
      ["keydown", false],
      ["keydown", true],
    ]),
  ).toEqual([false, false, true, true]);
});

test("a new press works at once, also when the release was not seen", () => {
  expect(
    reachesPage([
      ["keydown", false],
      ["keydown", true],
    ]),
  ).toEqual([true, true]);
});
