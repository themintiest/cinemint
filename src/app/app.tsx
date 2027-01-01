import type { Editor } from "@tiptap/react";
import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import { BUNDLED_FONT } from "../core/page-style";
import { blankElements } from "../core/screenplay";
import {
  type DocumentFile,
  SaveProblemNotice,
  saveStatus,
  SaveStatusLabel,
  useDocumentFile,
} from "../features/document-file";
import {
  ElementTypeMenu,
  MissingFontNotice,
  readContent,
  ScreenplayPage,
  UndoRedoButtons,
  useContent,
  useFontIsMissing,
  useScreenplayEditor,
} from "../features/writing";
import { KEYBOARD_PLATFORM } from "../shared/keyboard";
import type { AppServices } from "./composition";
import { type FileCommand, FileMenu } from "./file-menu";
import { SideBar } from "./side-bar";
import { listenForShortcuts } from "./window-shortcuts";

export function App({ documentFile, setWindowTitle }: AppServices) {
  const { t } = useTranslation();
  const { file, pageStyle, problem } = useDocumentFile(documentFile);
  const title = t("window.title", {
    name: file?.name ?? t("screenplay.untitled"),
  });
  const [initialElements] = useState(blankElements);
  const editor = useScreenplayEditor(initialElements, pageStyle);
  // Only the screen changes. The screenplay keeps the font it was written in.
  const fontIsMissing = useFontIsMissing(pageStyle.fontFamily);
  const shownFont = fontIsMissing ? BUNDLED_FONT : pageStyle.fontFamily;

  useEffect(() => {
    void setWindowTitle(title);
  }, [setWindowTitle, title]);

  const runFileCommand = (command: FileCommand) => {
    if (!editor) return;
    void documentFile[command](() => readContent(editor), {
      untitled: t("screenplay.untitled"),
      fileType: t("file.type"),
    });
  };
  /** For a button that disappears or a menu that closes. */
  const clickFileCommand = (command: FileCommand) => {
    editor?.view.focus();
    runFileCommand(command);
  };
  const onShortcut = useEffectEvent(runFileCommand);
  useEffect(
    () =>
      listenForShortcuts(
        window,
        KEYBOARD_PLATFORM,
        ["save", "saveAs"],
        (command) => onShortcut(command),
      ),
    [],
  );

  return (
    <div className="flex h-screen">
      <SideBar>
        <FileMenu onCommand={clickFileCommand} />
      </SideBar>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="grid h-[53px] shrink-0 grid-cols-[1fr_auto_1fr] items-center bg-chrome px-3">
          {editor && (
            <>
              <EditorSaveStatus
                documentFile={documentFile}
                editor={editor}
                onSave={() => clickFileCommand("save")}
              />
              <ElementTypeMenu editor={editor} />
              <div className="justify-self-end">
                <UndoRedoButtons editor={editor} />
              </div>
            </>
          )}
        </header>
        {problem && (
          <SaveProblemNotice
            onClose={() => {
              editor?.view.focus();
              documentFile.closeProblem();
            }}
            onSaveAs={() => clickFileCommand("saveAs")}
            problem={problem}
          />
        )}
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
    </div>
  );
}

interface EditorSaveStatusProps {
  documentFile: DocumentFile;
  editor: Editor;
  onSave: () => void;
}

/** A component of its own, so that typing renders nothing else again. */
function EditorSaveStatus({
  documentFile,
  editor,
  onSave,
}: EditorSaveStatusProps) {
  const state = useDocumentFile(documentFile);
  const status = useContent(editor, (content) => saveStatus(state, content));
  return <SaveStatusLabel onSave={onSave} status={status} />;
}
