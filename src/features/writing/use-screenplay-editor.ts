import { type Editor, useEditor } from "@tiptap/react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ScreenplayElement } from "../../core/screenplay";
import { toEditorContent } from "./conversion";
import { editorExtensions } from "./editor-extensions";

/** Creates the editor that owns the elements while the writer types. */
export function useScreenplayEditor(
  initialElements: readonly ScreenplayElement[],
): Editor | null {
  const { t } = useTranslation();
  const label = t("screenplay.text");
  const [content] = useState(() => toEditorContent(initialElements));
  const editorProps = useMemo(
    () => ({
      attributes: {
        class:
          "screenplay-page mx-auto min-h-[297mm] w-[210mm] bg-card py-[1in] shadow-page outline-none selection:bg-accent-strong",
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
    extensions: editorExtensions,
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
