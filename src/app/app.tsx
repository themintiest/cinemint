import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { blankElements } from "../core/screenplay";
import {
  ElementTypeMenu,
  ScreenplayPage,
  useScreenplayEditor,
} from "../features/writing";

interface AppProps {
  setWindowTitle: (title: string) => Promise<void>;
}

export function App({ setWindowTitle }: AppProps) {
  const { t } = useTranslation();
  const title = t("window.title", { name: t("screenplay.untitled") });
  const [initialElements] = useState(blankElements);
  const editor = useScreenplayEditor(initialElements);

  useEffect(() => {
    void setWindowTitle(title);
  }, [setWindowTitle, title]);

  return (
    <div className="flex h-screen flex-col">
      <header className="flex h-[53px] shrink-0 items-center justify-center bg-chrome">
        {editor && <ElementTypeMenu editor={editor} />}
      </header>
      <main className="min-h-0 flex-1 overflow-auto p-8">
        <ScreenplayPage editor={editor} />
      </main>
    </div>
  );
}
