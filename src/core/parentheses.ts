/**
 * Finds the one pair of parentheses around the whole text, ignoring spaces
 * outside it. `(a) and (b)` has none, because its first parenthesis closes
 * before the end.
 */
export function findEnclosingParentheses(
  text: string,
): { open: number; close: number } | null {
  const open = text.search(/\S/);
  const close = text.trimEnd().length - 1;
  if (text[open] !== "(" || text[close] !== ")") return null;

  let depth = 0;
  for (let index = open; index <= close; index += 1) {
    if (text[index] === "(") depth += 1;
    if (text[index] === ")") depth -= 1;
    if (depth === 0) return index === close ? { open, close } : null;
  }
  return null;
}
