import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { BUNDLED_FONT, DEFAULT_PAGE_STYLE } from "../core/page-style";
import { blankElements } from "../core/screenplay";
import {
  ElementTypeMenu,
  MissingFontNotice,
  ScreenplayPage,
  UndoRedoButtons,
  useFontIsMissing,
  useScreenplayEditor,
} from "../features/writing";

interface AppProps {
  setWindowTitle: (title: string) => Promise<void>;
}

export function App({ setWindowTitle }: AppProps) {
  const { t } = useTranslation();
  const title = t("window.title", { name: t("screenplay.untitled") });
  const [initialElements] = useState(blankElements);
  const [pageStyle] = useState(DEFAULT_PAGE_STYLE);
  const editor = useScreenplayEditor(initialElements, pageStyle);
  // Only the screen changes. The screenplay keeps the font it was written in.
  const fontIsMissing = useFontIsMissing(pageStyle.fontFamily);
  const shownFont = fontIsMissing ? BUNDLED_FONT : pageStyle.fontFamily;

  useEffect(() => {
    void setWindowTitle(title);
  }, [setWindowTitle, title]);

  return (
    <div className="flex h-screen flex-col">
      <header className="grid h-[53px] shrink-0 grid-cols-[1fr_auto_1fr] items-center bg-chrome px-3">
        {editor && (
          <>
            <div className="col-start-2">
              <ElementTypeMenu editor={editor} />
            </div>
            <div className="justify-self-end">
              <UndoRedoButtons editor={editor} />
            </div>
          </>
        )}
      </header>
      {fontIsMissing && (
        <MissingFontNotice
          editor={editor}
          missingFont={pageStyle.fontFamily}
          shownFont={shownFont}
        />
      )}
      <main className="min-h-0 flex-1 overflow-auto p-8">
        <ScreenplayPage
          editor={editor}
          pageStyle={pageStyle}
          shownFont={shownFont}
        />
      </main>
    </div>
  );
}
