import { ELEMENT_STYLES, type ElementType } from "./element-types";
import { findEnclosingParentheses } from "./parentheses";

/** Word uses \v for a line break inside a paragraph, and \f for a new page. */
const LINE_END = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/;

/**
 * The lines of pasted text, in NFC. Blank ones are left out of several lines:
 * other apps put them between paragraphs, where the page has its own spacing.
 */
export function pastedLines(text: string): string[] {
  const lines = text.normalize("NFC").split(LINE_END);
  return lines.length === 1
    ? lines.filter((line) => line !== "")
    : lines.filter((line) => line.trim() !== "");
}

/** Pasted text that is all the text of an element, as the element stores it. */
export function pastedElementText(type: ElementType, text: string): string {
  const pair =
    ELEMENT_STYLES[type].parentheses && findEnclosingParentheses(text);
  if (!pair) return text;
  const { open, close } = pair;
  return (
    text.slice(0, open) + text.slice(open + 1, close) + text.slice(close + 1)
  );
}
