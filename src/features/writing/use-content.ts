import { type Editor, useEditorState } from "@tiptap/react";

import { readContent, type WritingContent } from "./content";

/** Something about the content that the interface shows while it changes. */
export function useContent<T extends string | number | boolean>(
  editor: Editor,
  select: (content: WritingContent) => T,
): T {
  return useEditorState({
    editor,
    selector: ({ editor }) => select(readContent(editor)),
  });
}
