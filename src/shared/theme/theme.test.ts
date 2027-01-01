import { expect, test } from "vitest";

import css from "./theme.css?raw";

const TEXT = 4.5;
const OUTLINE = 3;

/** Follows a token to its palette value, such as `#c3e9da`. */
function colorOf(token: string): string {
  const palette = new RegExp(
    `--color-${token}: var\\((--palette-[\\w-]+)\\);`,
  ).exec(css)?.[1];
  const value =
    palette && new RegExp(`${palette}: (#[0-9a-f]{6});`).exec(css)?.[1];
  if (!value) throw new Error(`no opaque color for the token ${token}`);
  return value;
}

/** Relative luminance, as WCAG 2 defines it. */
function luminance(hex: string): number {
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(first: string, second: string): number {
  const [a, b] = [luminance(first), luminance(second)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test("the contrast formula gives the known extremes", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
  expect(contrast("#ffffff", "#ffffff")).toBe(1);
});

test.each([
  ["foreground", "card", TEXT],
  ["foreground", "chrome", TEXT],
  ["foreground", "accent", TEXT],
  ["foreground", "accent-strong", TEXT],
  ["foreground", "find", TEXT],
  ["foreground", "find-current", TEXT],
  ["muted-foreground", "card", TEXT],
  ["muted-foreground", "chrome", TEXT],
  ["muted-foreground", "accent", TEXT],
  ["muted-foreground", "accent-strong", TEXT],
  ["hint", "card", TEXT],
  ["primary-foreground", "primary", TEXT],
  ["primary-foreground", "primary-hover", TEXT],
  ["destructive", "destructive-soft", TEXT],
  ["ring", "destructive-soft", OUTLINE],
  ["notice-foreground", "notice", TEXT],
  ["ring", "card", OUTLINE],
  ["ring", "chrome", OUTLINE],
  ["ring", "background", OUTLINE],
  ["input", "card", OUTLINE],
  ["input", "chrome", OUTLINE],
])("%s on %s has a contrast of at least %d", (front, back, minimum) => {
  expect(contrast(colorOf(front), colorOf(back))).toBeGreaterThanOrEqual(
    minimum,
  );
});
