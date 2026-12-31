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

export function selectedElementNodes(selection: Selection): ElementNode[] {
  const { $from, from, to, empty } = selection;
  const found = elementNodes($from.doc, from, to);
  const last = found.at(-1);
  // Selecting a whole line often ends at the start of the next one, where
  // nothing looks selected. An empty line has no other place to end.
  const endsBeforeText =
    last && last.node.content.size > 0 && to === last.position + 1;
  if (!empty && found.length > 1 && endsBeforeText) found.pop();
  return found;
}
