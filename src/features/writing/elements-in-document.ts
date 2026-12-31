import type { Node } from "@tiptap/pm/model";
import type { Selection } from "@tiptap/pm/state";

export const ELEMENT_NODE = "element";

export interface ElementNode {
  node: Node;
  /** The position before the node. Its text starts one further. */
  position: number;
}

/**
 * Lists the element nodes between two positions, in order. With conversion.ts,
 * this is the only code that knows how the editor nests its content.
 */
export function elementNodes(
  doc: Node,
  from = 0,
  to = doc.content.size,
): ElementNode[] {
  const found: ElementNode[] = [];
  doc.nodesBetween(from, to, (node, position) => {
    if (node.type.name !== ELEMENT_NODE) return true;
    found.push({ node, position });
    return false;
  });
  return found;
}

/**
 * The lines that a command on the selection changes, and whose type the menu
 * shows. A line that the selection only touches at its start or end does not
 * look selected, so it is left out. That includes an empty line at either end
 * of the selection. When no line is left, it is the one with the cursor.
 */
export function selectedElementNodes(selection: Selection): ElementNode[] {
  const { $from, from, to, head } = selection;
  const covered = elementNodes($from.doc, from, to).filter(
    ({ node, position }) => {
      const start = position + 1;
      return from < start + node.content.size && to > start;
    },
  );
  return covered.length > 0 ? covered : elementNodes($from.doc, head, head);
}
