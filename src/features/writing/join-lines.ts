import { TextSelection, type Transaction } from "@tiptap/pm/state";

import { joinElements } from "../../core/join-elements";
import { elementValues, toEditorAttributes } from "./conversion";
import { elementNodes } from "./elements-in-document";

/**
 * Deletes everything between two places in the text and puts the cursor there.
 * Two different lines become one. ProseMirror would choose its ID, type and
 * page break in another way.
 */
export function joinLines(
  tr: Transaction,
  from: number,
  to: number,
): Transaction {
  const [earlier] = elementNodes(tr.doc, from, from);
  const [later] = elementNodes(tr.doc, to, to);
  if (!earlier || !later) throw new Error("not a place in the text");

  const textStart = earlier.position + 1;
  const textEnd = later.position + 1 + later.node.content.size;
  tr.delete(from, to);
  if (earlier.position !== later.position) {
    const values = joinElements(
      { values: elementValues(earlier.node), isEmpty: from === textStart },
      { values: elementValues(later.node), isEmpty: to === textEnd },
    );
    const attributes = toEditorAttributes(values);
    if (!earlier.node.hasMarkup(earlier.node.type, attributes)) {
      tr.setNodeMarkup(earlier.position, null, attributes);
    }
  }
  return tr.setSelection(TextSelection.create(tr.doc, from));
}
