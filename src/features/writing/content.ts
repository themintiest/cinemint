import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";

import type { ScreenplayElement } from "../../core/screenplay";
import { fromEditorDocument } from "./conversion";
import { elementNodes } from "./elements-in-document";

/** What the editor holds at one moment. Later typing does not change it. */
export class WritingContent {
  // The editor never changes a document, but makes a new one for each edit.
  constructor(private readonly doc: Node) {}

  get elements(): readonly ScreenplayElement[] {
    return fromEditorDocument(this.doc);
  }

  get hasText(): boolean {
    return elementNodes(this.doc).some(({ node }) => node.content.size > 0);
  }

  /** Fast enough for every key, because unchanged lines are the same objects. */
  equals(other: unknown): boolean {
    return other instanceof WritingContent && this.doc.eq(other.doc);
  }
}

export function readContent(editor: Editor): WritingContent {
  return new WritingContent(editor.state.doc);
}
