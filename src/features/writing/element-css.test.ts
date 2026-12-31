import { expect, test } from "vitest";

import { elementCss } from "./element-css";

function ruleOf(selector: string): string | undefined {
  return elementCss.split(`${selector} {`)[1]?.split("}")[0];
}

test("positions, capitals and bold come from the table", () => {
  const heading = ruleOf('[data-element-type="sceneHeading"]');
  expect(heading).toContain("margin-left: 1.5in;");
  expect(heading).toContain("margin-right: 1in;");
  expect(heading).toContain("margin-top: 1lh;");
  expect(heading).toContain("text-transform: uppercase;");
  expect(heading).toContain("font-weight: bold;");

  const dialogue = ruleOf('[data-element-type="dialogue"]');
  expect(dialogue).toContain("margin-left: 2.5in;");
  expect(dialogue).toContain("width: 3.5in;");
  expect(dialogue).toContain("margin-top: 0lh;");
  expect(dialogue).toContain("text-transform: none;");
  expect(dialogue).toContain("font-weight: normal;");

  expect(ruleOf('[data-element-type="transition"]')).toContain(
    "text-align: right;",
  );
});

test("only types that show no formatting hide it", () => {
  const hides = (type: string) =>
    ruleOf(`[data-element-type="${type}"] :is(strong, em, u, s)`) !== undefined;
  expect(hides("character")).toBe(true);
  expect(hides("special")).toBe(false);
});

test("only a Parenthetical shows parentheses", () => {
  expect(elementCss.match(/content: "\("/g)).toHaveLength(1);
  expect(ruleOf('[data-element-type="parenthetical"]::before')).toContain("(");
  expect(ruleOf('[data-element-type="parenthetical"]::after')).toContain(")");
});
