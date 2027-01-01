import { ELEMENT_STYLES } from "./element-types";
import { newId } from "./new-id";
import {
  blankElements,
  type ScreenplayElement,
  type TextRun,
} from "./screenplay";
import { storedText } from "./stored-text";

/**
 * The elements of a file as the app works with them: text as it is stored, an
 * ID of its own for each element, and at least one element. The writer changed
 * nothing, so this is not an edit.
 */
export function repairedElements(
  elements: readonly ScreenplayElement[],
): ScreenplayElement[] {
  if (elements.length === 0) return blankElements();

  const seen = new Set<string>();
  return elements.map(({ id, type, content, centered, pageBreakBefore }) => {
    const element: ScreenplayElement = {
      // The first one keeps the ID.
      id: seen.has(id) ? newId() : id,
      type,
      content: repairedRuns(content),
    };
    seen.add(id);
    if (centered && ELEMENT_STYLES[type].canBeCentered) element.centered = true;
    if (pageBreakBefore) element.pageBreakBefore = true;
    return element;
  });
}

/** One run for each change of formatting, as in text that was typed here. */
function repairedRuns(content: readonly TextRun[]): TextRun[] {
  const runs: TextRun[] = [];
  for (const { text, marks } of content) {
    if (storedText(text) === "") continue;
    const run: TextRun = { text };
    if (marks && marks.length > 0) run.marks = [...new Set(marks)];
    const previous = runs.at(-1);
    if (previous && formatting(previous) === formatting(run)) {
      previous.text += text;
    } else {
      runs.push(run);
    }
  }
  // Only now, because a letter and its accent can come from two runs.
  return runs.map((run) => ({
    ...run,
    // Another program can write line breaks in the way of Windows.
    text: storedText(run.text).replace(/\r\n?/g, "\n"),
  }));
}

const formatting = ({ marks = [] }: TextRun) => [...marks].sort().join();
