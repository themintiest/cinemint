import type { Command, Transaction } from "@tiptap/pm/state";

import { ELEMENT_STYLES, type ElementType } from "../../core/element-types";
import { findEnclosingParentheses } from "../../core/parentheses";
import { type ElementNode, selectedElementNodes } from "./elements-in-document";
import { ownStep } from "./own-step";

/** Changes every selected element to one type. IDs and formatting stay. */
export function setElementType(type: ElementType): Command {
  return ownStep((state, dispatch, view) => {
    // Changing the line now could lose the letters an input method is composing.
    if (view?.composing) return false;

    const tr = state.tr;
    for (const { node, position } of selectedElementNodes(state.selection)) {
      const moved = { node, position: tr.mapping.map(position) };
      changeElementType(tr, moved, type);
    }
    if (!tr.docChanged) return false;
    dispatch?.(tr);
    return true;
  });
}

/** Changes one element, at its position in the document of the transaction. */
export function changeElementType(
  tr: Transaction,
  { node, position }: ElementNode,
  type: ElementType,
): void {
  if (node.attrs.elementType === type) return;

  const { canBeCentered, parentheses } = ELEMENT_STYLES[type];
  tr.setNodeAttribute(position, "elementType", type);
  if (node.attrs.centered && !canBeCentered) {
    tr.setNodeAttribute(position, "centered", false);
  }

  const pair = parentheses && findEnclosingParentheses(node.textContent);
  if (pair) {
    const text = position + 1;
    tr.delete(text + pair.close, text + pair.close + 1);
    tr.delete(text + pair.open, text + pair.open + 1);
  }
}

/** The type of the selected elements, or "mixed" when they differ. */
export function selectedElementType(
  selection: Parameters<typeof selectedElementNodes>[0],
): ElementType | "mixed" {
  const types = new Set(
    selectedElementNodes(selection).map(
      ({ node }) => node.attrs.elementType as ElementType,
    ),
  );
  const [first] = types;
  return first && types.size === 1 ? first : "mixed";
}
