import type { Editor } from "@tiptap/core";

import type { ScreenplayElement } from "../../core/screenplay";
import { fromEditorDocument } from "./conversion";

/** A read-only copy of the elements as they are now. */
export function readElements(editor: Editor): readonly ScreenplayElement[] {
  return fromEditorDocument(editor.state.doc);
}
