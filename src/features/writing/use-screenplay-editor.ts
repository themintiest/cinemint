import { type Editor, useEditor } from "@tiptap/react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { PageStyle } from "../../core/page-style";
import type { ScreenplayElement } from "../../core/screenplay";
import type { TypeShortcuts } from "../../core/type-shortcuts";
import { toEditorContent } from "./conversion";
import { editorExtensions } from "./editor-extensions";
import { createLineBreaks } from "./line-breaks";
import { createTypeShortcuts } from "./type-shortcuts";

/**
 * Creates the editor that owns the elements while the writer types. It asks for
 * the type shortcuts at each key press, so a change does not create it again.
 */
export function useScreenplayEditor(
  initialElements: readonly ScreenplayElement[],
  pageStyle: PageStyle,
  getTypeShortcuts: () => TypeShortcuts,
): Editor | null {
  const { t } = useTranslation();
  const label = t("screenplay.text");
  const [content] = useState(() => toEditorContent(initialElements));
  const [extensions] = useState(() => [
    ...editorExtensions,
    createTypeShortcuts(getTypeShortcuts),
    createLineBreaks(pageStyle),
  ]);
  const editorProps = useMemo(
    () => ({
      attributes: {
        class:
          "screenplay-page mx-auto bg-card shadow-page outline-none selection:bg-accent-strong",
        "aria-label": label,
        "aria-multiline": "true",
        // The webview must not correct what the writer types.
        spellcheck: "false",
        autocorrect: "off",
        autocapitalize: "off",
      },
    }),
    [label],
  );

  return useEditor({
    extensions,
    content,
    editorProps,
    autofocus: "start",
    immediatelyRender: false,
    // Tiptap would add a <style> tag, which the content security policy blocks.
    injectCSS: false,
    // Its key handling resets the type and ID of an empty first line.
    enableCoreExtensions: { keymap: false },
  });
}
