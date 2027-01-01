import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";

import { createDocumentFile } from "../features/document-file";
import { createMemoryFileStore } from "../features/document-file/memory-file-store";
import { openSettings } from "../features/settings";
import { inMemorySettingsStore } from "../features/settings/in-memory-settings-store";
import { createTranslations } from "../shared/i18n/i18n";
import { App } from "./app";

test("before the editor starts, the window has a side bar with File and Settings, an empty toolbar and the page", async () => {
  const settings = await openSettings(inMemorySettingsStore(), {
    language: "vi",
  });
  const documentFile = createDocumentFile({
    fileStore: createMemoryFileStore(new Map()),
    chooseOpenPath: () => Promise.resolve(null),
    chooseSavePath: () => Promise.resolve(null),
    isSameFile: () => Promise.resolve(false),
  });
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createTranslations("vi")}>
      <App
        documentFile={documentFile}
        settings={settings}
        setWindowTitle={() => Promise.resolve()}
      />
    </I18nextProvider>,
  );

  expect(markup).toMatch(
    /^<div [^>]*><div [^>]*><button [^>]*>.*Tệp<\/button><button [^>]*>.*Cài đặt<\/button><\/div><div [^>]*><header [^>]*><\/header><main [^>]*><div><\/div><\/main><\/div><\/div>$/,
  );
});
