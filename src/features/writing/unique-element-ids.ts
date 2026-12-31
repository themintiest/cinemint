import { Plugin } from "@tiptap/pm/state";

import { newId } from "../../core/new-id";
import { elementNodes } from "./elements-in-document";

/**
 * Gives a new ID to every element that has none or repeats an earlier one, in
 * the same step as the change that caused it.
 */
export function uniqueElementIds(): Plugin {
  return new Plugin({
    appendTransaction(transactions, _oldState, newState) {
      if (!transactions.some(({ docChanged }) => docChanged)) return null;

      const seen = new Set<unknown>([null]);
      const tr = newState.tr;
      for (const { node, position } of elementNodes(newState.doc)) {
        if (seen.has(node.attrs.id)) {
          tr.setNodeAttribute(position, "id", newId());
        }
        seen.add(node.attrs.id);
      }
      return tr.docChanged ? tr : null;
    },
  });
}
