import type { JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";

import type { ElementType } from "../../core/element-types";
import type {
  ElementValues,
  Mark,
  ScreenplayElement,
  TextRun,
} from "../../core/screenplay";
import { ELEMENT_NODE, elementNodes } from "./elements-in-document";

export function toEditorContent(
  elements: readonly ScreenplayElement[],
): JSONContent {
  return {
    type: "doc",
    content: elements.map((element) => ({
      type: ELEMENT_NODE,
      attrs: toEditorAttributes(element),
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
  return elementNodes(doc).map(({ node }) => ({
    ...elementValues(node),
    content: node.children.map(toTextRun),
  }));
}

export function toEditorAttributes(values: ElementValues) {
  return {
    id: values.id,
    elementType: values.type,
    centered: values.centered ?? false,
    pageBreakBefore: values.pageBreakBefore ?? false,
  };
}

export function elementValues(node: Node): ElementValues {
  const values: ElementValues = {
    id: node.attrs.id as string,
    type: node.attrs.elementType as ElementType,
  };
  if (node.attrs.centered) values.centered = true;
  if (node.attrs.pageBreakBefore) values.pageBreakBefore = true;
  return values;
}

function toTextRun(node: Node): TextRun {
  const run: TextRun = { text: node.text ?? "" };
  if (node.marks.length > 0) {
    run.marks = node.marks.map(({ type }) => type.name as Mark);
  }
  return run;
}
