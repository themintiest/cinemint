import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { BUNDLED_FONT, DEFAULT_PAGE_STYLE } from "../core/page-style";
import { blankElements } from "../core/screenplay";
import { FIXED_SHORTCUTS } from "../core/shortcuts";
import {
  SettingsButton,
  SettingsDialog,
  type SettingsService,
} from "../features/settings";
import {
  ElementTypeMenu,
  MissingFontNotice,
  ScreenplayPage,
  UndoRedoButtons,
  useFontIsMissing,
  useScreenplayEditor,
} from "../features/writing";
import { KEYBOARD_PLATFORM } from "../shared/keyboard";
import { ignoreHeldKey } from "./ignore-held-key";
import { onWindowShortcut } from "./window-shortcut";

interface AppProps {
  setWindowTitle: (title: string) => Promise<void>;
  settings: SettingsService;
}

export function App({ setWindowTitle, settings }: AppProps) {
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

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const focusBeforeSettings = useRef<Element | null>(null);
  const openSettings = useCallback(() => {
    focusBeforeSettings.current = document.activeElement;
    // WebKit sends keys to the selection even when the focus is elsewhere. The
    // editor puts it back when it gets the focus.
    document.getSelection()?.removeAllRanges();
    setIsSettingsOpen(true);
  }, []);
  const restoreFocus = () => {
    ignoreHeldKey(window);
    const before = focusBeforeSettings.current;
    const isOutsidePage =
      before instanceof HTMLElement &&
      before !== document.body &&
      before !== editor?.view.dom;
    if (isOutsidePage) before.focus();
    // Focusing the element alone could move the cursor.
    else editor?.view.focus();
  };

  useEffect(
    () =>
      onWindowShortcut(
        window,
        FIXED_SHORTCUTS[KEYBOARD_PLATFORM].settings,
        openSettings,
      ),
    [openSettings],
  );

  return (
    <div className="flex h-screen">
      <div className="flex w-[78px] shrink-0 flex-col justify-end bg-card p-2">
        <SettingsButton onOpen={openSettings} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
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
      <SettingsDialog
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onRestoreFocus={restoreFocus}
        settings={settings}
      />
    </div>
  );
}
