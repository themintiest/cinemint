import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { AFTER_COMPOSING_MS } from "./composition";
import { finishWord } from "./leave-page";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Waits in the way Settings does, and tells when it may open. */
function waitFor(view: { composing: boolean }, wasComposing = false) {
  const opened = vi.fn();
  void finishWord(view, wasComposing).then(opened);
  return opened;
}
const pass = (time: number) => vi.advanceTimersByTimeAsync(time);

test("without a word, there is no wait", async () => {
  const opened = waitFor({ composing: false });
  await pass(0);
  expect(opened).toHaveBeenCalled();
});

test("a word that has just ended can still reach the document", async () => {
  const opened = waitFor({ composing: false }, true);
  await pass(AFTER_COMPOSING_MS - 1);
  expect(opened).not.toHaveBeenCalled();
  await pass(1);
  expect(opened).toHaveBeenCalled();
});

test("a word is never cut off, also one that starts during the wait", async () => {
  const view = { composing: true };
  const opened = waitFor(view);
  await pass(10_000);
  view.composing = false;
  await pass(AFTER_COMPOSING_MS / 2);
  view.composing = true;
  await pass(10_000);
  expect(opened).not.toHaveBeenCalled();

  // Also when the input method sends no event at the end.
  view.composing = false;
  await pass(2 * AFTER_COMPOSING_MS);
  expect(opened).toHaveBeenCalled();
});

test("a word that starts right after the last one is waited for too", async () => {
  const view = { composing: false };
  const opened = waitFor(view, true);
  await pass(AFTER_COMPOSING_MS / 2);
  view.composing = true;
  await pass(AFTER_COMPOSING_MS);
  expect(opened).not.toHaveBeenCalled();
});
