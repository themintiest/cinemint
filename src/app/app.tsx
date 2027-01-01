import type { Editor } from "@tiptap/react";
import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from "react";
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
import { SettingsButton, SettingsDialog } from "../features/settings";
import {
  ElementTypeMenu,
  MissingFontNotice,
  readContent,
  returnToPage,
  ScreenplayPage,
  UndoRedoButtons,
  useContent,
  useDialogOverPage,
  useFontIsMissing,
  useScreenplayEditor,
} from "../features/writing";
import { KEYBOARD_PLATFORM } from "../shared/keyboard";
import type { AppServices } from "./composition";
import { type FileCommand, FileMenu } from "./file-menu";
import { SideBar } from "./side-bar";
import { listenForShortcuts } from "./window-shortcuts";

export function App({ documentFile, setWindowTitle, settings }: AppServices) {
  const { t } = useTranslation();
  const { file, pageStyle, problem } = useDocumentFile(documentFile);
  const title = t("window.title", {
    name: file?.name ?? t("screenplay.untitled"),
  });
  const [initialElements] = useState(blankElements);
  const getTypeShortcuts = () => settings.getState().settings.typeShortcuts;
  const typeShortcuts = useSyncExternalStore(
    settings.subscribe,
    getTypeShortcuts,
    getTypeShortcuts,
  );
  const editor = useScreenplayEditor(
    initialElements,
    pageStyle,
    getTypeShortcuts,
  );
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
    if (editor) returnToPage(editor);
    runFileCommand(command);
  };
  const settingsDialog = useDialogOverPage(editor);
  const onShortcut = useEffectEvent((command: FileCommand | "settings") => {
    if (command === "settings") settingsDialog.open();
    else runFileCommand(command);
  });
  useEffect(
    () =>
      listenForShortcuts(
        window,
        KEYBOARD_PLATFORM,
        ["save", "saveAs", "settings"],
        (command) => onShortcut(command),
      ),
    [],
  );

  return (
    <div className="flex h-screen">
      <SideBar>
        <FileMenu onCommand={clickFileCommand} />
        <SettingsButton trigger={settingsDialog.trigger} />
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
              <ElementTypeMenu editor={editor} typeShortcuts={typeShortcuts} />
              <div className="justify-self-end">
                <UndoRedoButtons editor={editor} />
              </div>
            </>
          )}
        </header>
        {problem && (
          <SaveProblemNotice
            onClose={() => {
              if (editor) returnToPage(editor);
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
      <SettingsDialog
        isOpen={settingsDialog.isOpen}
        onClose={settingsDialog.close}
        settings={settings}
      />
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
