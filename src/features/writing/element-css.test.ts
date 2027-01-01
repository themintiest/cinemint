import { expect, test } from "vitest";

import { DEFAULT_PAGE_STYLE, type PageStyle } from "../../core/page-style";
import { screenplayCss } from "./element-css";

const css = screenplayCss(DEFAULT_PAGE_STYLE, DEFAULT_PAGE_STYLE.fontFamily);

function ruleOf(selector: string, sheet = css): string | undefined {
  return sheet.split(`${selector} {`)[1]?.split("}")[0];
}

test("positions, capitals and bold come from the table", () => {
  const heading = ruleOf('[data-element-type="sceneHeading"]');
  expect(heading).toContain("margin-left: 1.5in;");
  expect(heading).toContain("margin-top: 1lh;");
  expect(heading).toContain("text-transform: uppercase;");
  expect(heading).toContain("font-weight: bold;");

  const dialogue = ruleOf('[data-element-type="dialogue"]');
  expect(dialogue).toContain("margin-left: 2.5in;");
  expect(dialogue).toContain("margin-top: 0lh;");
  expect(dialogue).toContain("text-transform: none;");
  expect(dialogue).toContain("font-weight: normal;");

  const transition = ruleOf('[data-element-type="transition"]');
  expect(transition).toContain("margin-left: auto;");
  expect(transition).toContain("margin-right: 1in;");
  expect(transition).toContain("text-align: right;");
});

test.each([
  // paper, size, Action, Dialogue, Parenthetical with its "("
  ["A4", 12, 57, 35, 25],
  ["Letter", 12, 60, 35, 25],
  ["Letter", 14, 51, 30, 21],
] as const)(
  "on %s at %dpt the lines are as wide as their characters",
  (pageSize, fontSizePt, action, dialogue, parenthetical) => {
    const style: PageStyle = { ...DEFAULT_PAGE_STYLE, pageSize, fontSizePt };
    const sheet = screenplayCss(style, "Courier New");
    const widthOf = (type: string) =>
      ruleOf(`[data-element-type="${type}"]`, sheet);
    expect(widthOf("action")).toContain(`calc(${action}ch + 1ch / 3)`);
    expect(widthOf("dialogue")).toContain(`calc(${dialogue}ch + 1ch / 3)`);
    expect(widthOf("parenthetical")).toContain(
      `calc(${parenthetical}ch + 1ch / 3)`,
    );
    expect(ruleOf(".screenplay-page", sheet)).toContain(
      `font-size: ${fontSizePt}pt;`,
    );
  },
);

test("another font on the screen changes nothing but the font", () => {
  const other = screenplayCss(DEFAULT_PAGE_STYLE, "Cinemint Mono");
  expect(other).toContain('font-family: "Cinemint Mono"');
  const withoutFont = (sheet: string) => sheet.replace(/font-family: .*/, "");
  expect(withoutFont(other)).toBe(withoutFont(css));
});

test("only types that show no formatting hide it", () => {
  const hides = (type: string) =>
    ruleOf(`[data-element-type="${type}"] :is(strong, em, u, s)`) !== undefined;
  expect(hides("character")).toBe(true);
  expect(hides("special")).toBe(false);
});

test("only a Parenthetical shows parentheses", () => {
  expect(css.match(/content: "\("/g)).toHaveLength(1);
  expect(ruleOf('[data-element-type="parenthetical"]::before')).toContain("(");
  expect(ruleOf('[data-element-type="parenthetical"]::after')).toContain(")");
});
