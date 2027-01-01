import "./cinemint-mono.css";
import "./screenplay-page.css";

import { type Editor, EditorContent } from "@tiptap/react";
import { useLayoutEffect } from "react";

import type { PageStyle } from "../../core/page-style";
import { screenplayCss } from "./element-css";

interface ScreenplayPageProps {
  editor: Editor | null;
  pageStyle: PageStyle;
  /** Differs from the font of the page style when that one is missing. */
  shownFont: string;
}

/** The page: one long sheet of paper width, without page breaks. */
export function ScreenplayPage({
  editor,
  pageStyle,
  shownFont,
}: ScreenplayPageProps) {
  useLayoutEffect(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(screenplayCss(pageStyle, shownFont));
    document.adoptedStyleSheets.push(sheet);
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (adopted) => adopted !== sheet,
      );
    };
  }, [pageStyle, shownFont]);

  return <EditorContent editor={editor} />;
}
