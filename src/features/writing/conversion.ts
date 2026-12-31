import type { JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";

import type { ElementType } from "../../core/element-types";
import type { Mark, ScreenplayElement, TextRun } from "../../core/screenplay";
import { ELEMENT_NODE, elementNodes } from "./elements-in-document";

export function toEditorContent(
  elements: readonly ScreenplayElement[],
): JSONContent {
  return {
    type: "doc",
    content: elements.map((element) => ({
      type: ELEMENT_NODE,
      attrs: {
        id: element.id,
        elementType: element.type,
        centered: element.centered ?? false,
        pageBreakBefore: element.pageBreakBefore ?? false,
      },
      content: element.content
        // The editor does not accept a run without text.
        .filter(({ text }) => text !== "")
        .map(({ text, marks = [] }) => ({
          type: "text",
          text,
          marks: marks.map((type) => ({ type })),
        })),
    })),
  };
}

export function fromEditorDocument(doc: Node): ScreenplayElement[] {
  return elementNodes(doc).map(({ node }) => {
    const element: ScreenplayElement = {
      id: node.attrs.id as string,
      type: node.attrs.elementType as ElementType,
      content: node.children.map(toTextRun),
    };
    if (node.attrs.centered) element.centered = true;
    if (node.attrs.pageBreakBefore) element.pageBreakBefore = true;
    return element;
  });
}

function toTextRun(node: Node): TextRun {
  const run: TextRun = { text: node.text ?? "" };
  if (node.marks.length > 0) {
    run.marks = node.marks.map(({ type }) => type.name as Mark);
  }
  return run;
}
