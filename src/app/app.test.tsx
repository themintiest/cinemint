import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";

import { createDocumentFile } from "../features/document-file";
import { createMemoryFileStore } from "../features/document-file/memory-file-store";
import { createTranslations } from "../shared/i18n/i18n";
import { App } from "./app";

test("before the editor starts, the window has a side bar with File, an empty toolbar and the page", () => {
  const documentFile = createDocumentFile({
    fileStore: createMemoryFileStore(new Map()),
    chooseSavePath: () => Promise.resolve(null),
    isSameFile: () => Promise.resolve(false),
  });
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createTranslations("vi")}>
      <App
        documentFile={documentFile}
        setWindowTitle={() => Promise.resolve()}
      />
    </I18nextProvider>,
  );

  expect(markup).toMatch(
    /^<div [^>]*><div [^>]*><button [^>]*>.*Tệp<\/button><\/div><div [^>]*><header [^>]*><\/header><main [^>]*><div><\/div><\/main><\/div><\/div>$/,
  );
});
