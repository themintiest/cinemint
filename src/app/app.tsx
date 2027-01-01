import type { Editor } from "@tiptap/react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { BUNDLED_FONT } from "../core/page-style";
import { blankElements } from "../core/screenplay";
import {
  type DocumentFile,
  OpenProblemNotice,
  SaveProblemNotice,
  saveStatus,
  SaveStatusLabel,
  type ScreenplayEditor,
  UnsavedChangesDialog,
  useDocumentFile,
} from "../features/document-file";
import { SettingsButton, SettingsDialog } from "../features/settings";
import {
  ElementTypeMenu,
  endWord,
  ignoreHeldKey,
  loadScreenplay,
  MissingFontNotice,
  readContent,
  returnToPage,
  ScreenplayPage,
  UndoRedoButtons,
  useContent,
  useDialogOverPage,
  useFontIsMissing,
  useScreenplayEditor,
  waitForWord,
} from "../features/writing";
import { KEYBOARD_PLATFORM } from "../shared/keyboard";
import type { AppServices } from "./composition";
import { FILE_COMMANDS, type FileCommand, FileMenu } from "./file-menu";
import { SideBar } from "./side-bar";
import { useUnsavedChangesQuestion } from "./use-unsaved-changes-question";
import { listenForShortcuts } from "./window-shortcuts";

export function App({ documentFile, setWindowTitle, settings }: AppServices) {
  const { t } = useTranslation();
  const { file, openProblem, pageStyle, problem } =
    useDocumentFile(documentFile);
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

  const settingsDialog = useDialogOverPage(editor);
  const question = useUnsavedChangesQuestion(editor);
  const scrollArea = useRef<HTMLElement>(null);
  /** Goes up when another screenplay is on the page. */
  const [replacements, setReplacements] = useState(0);
  const replaceScreenplay = async (editor: Editor, command: "new" | "open") => {
    if (settingsDialog.isBusy()) return;
    // Enter held in the dialog of the system goes on here after it closes.
    ignoreHeldKey(window);
    const screenplayEditor: ScreenplayEditor = {
      read: () => readContent(editor),
      endWord: () => endWord(editor),
      waitUntilFree: async () => {
        // The question must not open over Settings.
        do await waitForWord(editor);
        while (settingsDialog.isBusy());
      },
      load: (...content) => loadScreenplay(editor, ...content),
    };
    const hasReplaced = await (command === "new"
      ? documentFile.startNew(screenplayEditor, question.ask, names)
      : documentFile.open(screenplayEditor, question.ask, names));
    if (!hasReplaced) return;
    setReplacements((count) => count + 1);
    scrollArea.current?.scrollTo(0, 0);
    returnToPage(editor);
  };

  const names = {
    untitled: t("screenplay.untitled"),
    fileType: t("file.type"),
  };
  const runFileCommand = (command: FileCommand) => {
    // Keys can come from outside the question while it is open.
    if (!editor || question.dialog.isOpen) return;
    if (command === "new" || command === "open") {
      void replaceScreenplay(editor, command);
    } else void documentFile[command](() => readContent(editor), names);
  };
  /** For a button that disappears or a menu that closes. */
  const clickFileCommand = (command: FileCommand) => {
    if (editor) returnToPage(editor);
    runFileCommand(command);
  };
  const openSettings = (open: () => void) => {
    if (!question.dialog.isOpen) open();
  };
  const onShortcut = useEffectEvent((command: FileCommand | "settings") => {
    if (command === "settings") openSettings(settingsDialog.open);
    else runFileCommand(command);
  });
  useEffect(
    () =>
      listenForShortcuts(
        window,
        KEYBOARD_PLATFORM,
        [...FILE_COMMANDS, "settings"],
        (command) => onShortcut(command),
      ),
    [],
  );

  return (
    <div className="flex h-screen">
      <SideBar>
        <FileMenu onCommand={clickFileCommand} />
        <SettingsButton
          trigger={{
            ...settingsDialog.trigger,
            onClick: (event) =>
              openSettings(() => settingsDialog.trigger.onClick(event)),
          }}
        />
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
              if (editor) returnToPage(editor);
              documentFile.closeProblem();
            }}
            onSaveAs={() => clickFileCommand("saveAs")}
            problem={problem}
          />
        )}
        {openProblem && (
          <OpenProblemNotice
            onClose={() => {
              if (editor) returnToPage(editor);
              documentFile.closeOpenProblem();
            }}
            problem={openProblem}
          />
        )}
        {fontIsMissing && (
          <MissingFontNotice
            // Says it again for another screenplay.
            key={replacements}
            editor={editor}
            missingFont={pageStyle.fontFamily}
            shownFont={shownFont}
          />
        )}
        <main className="min-h-0 flex-1 overflow-auto p-8" ref={scrollArea}>
          <ScreenplayPage
            editor={editor}
            pageStyle={pageStyle}
            shownFont={shownFont}
          />
        </main>
      </div>
      <UnsavedChangesDialog {...question.dialog} />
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
