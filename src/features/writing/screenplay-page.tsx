import "./screenplay-page.css";

import { type Editor, EditorContent } from "@tiptap/react";
import { useLayoutEffect } from "react";

import { elementCss } from "./element-css";

/** The page: one long sheet of A4 width, without page breaks. */
export function ScreenplayPage({ editor }: { editor: Editor | null }) {
  useLayoutEffect(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(elementCss);
    document.adoptedStyleSheets.push(sheet);
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (adopted) => adopted !== sheet,
      );
    };
  }, []);

  return <EditorContent editor={editor} />;
}
