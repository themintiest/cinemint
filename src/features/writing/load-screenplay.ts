import type { Editor } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";

import type { PageStyle } from "../../core/page-style";
import type { ScreenplayElement } from "../../core/screenplay";
import { readContent, type WritingContent } from "./content";
import { toEditorContent } from "./conversion";
import { withPageStyle } from "./line-breaks";

/**
 * Puts another screenplay on the page, with the cursor at its start and nothing
 * to undo. Gives the content as the editor holds it. When this throws, the page
 * is as it was. Must not run while an input method is composing.
 */
export function loadScreenplay(
  editor: Editor,
  elements: readonly ScreenplayElement[],
  pageStyle: PageStyle,
): WritingContent {
  const { state: previous, schema, view } = editor;
  const doc = schema.nodeFromJSON(toEditorContent(elements));
  doc.check();
  // A new state, not a change of the old one: that would be an undo step, and
  // the steps of the last screenplay would stay.
  const state = EditorState.create({
    doc,
    plugins: withPageStyle(previous.plugins, pageStyle),
  });
  try {
    view.updateState(state);
    // Changes nothing, but tells the buttons and the save status to look again.
    view.dispatch(state.tr);
  } catch (error) {
    view.updateState(previous);
    throw error;
  }
  return readContent(editor);
}
