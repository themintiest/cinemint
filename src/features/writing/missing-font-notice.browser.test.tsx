import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { DEFAULT_PAGE_STYLE } from "../../core/page-style";
import { blankElements } from "../../core/screenplay";
import { DEFAULT_TYPE_SHORTCUTS } from "../../core/type-shortcuts";
import { createTranslations } from "../../shared/i18n/i18n";
import { MissingFontNotice } from "./missing-font-notice";
import { ScreenplayPage } from "./screenplay-page";
import { useScreenplayEditor } from "./use-screenplay-editor";

const ELEMENTS = blankElements();

function PageWithNotice() {
  const editor = useScreenplayEditor(
    ELEMENTS,
    DEFAULT_PAGE_STYLE,
    () => DEFAULT_TYPE_SHORTCUTS,
  );
  return (
    <>
      <MissingFontNotice
        editor={editor}
        missingFont="Missing Mono"
        shownFont={DEFAULT_PAGE_STYLE.fontFamily}
      />
      <ScreenplayPage
        editor={editor}
        pageStyle={DEFAULT_PAGE_STYLE}
        shownFont={DEFAULT_PAGE_STYLE.fontFamily}
      />
    </>
  );
}

test("Enter held on Close of the notice does not change the page", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  root.render(
    <I18nextProvider i18n={createTranslations("en")}>
      <PageWithNotice />
    </I18nextProvider>,
  );
  const screenplay = page.getByRole("textbox");
  const close = page.getByRole("button", { name: "Close" });
  await expect.element(screenplay).toHaveFocus();
  await userEvent.keyboard("Mưa rơi");
  await userEvent.keyboard("{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}");

  (close.element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter>20/}");

  await expect.element(close).not.toBeInTheDocument();
  await expect.element(screenplay).toHaveFocus();
  // The first line is a Scene Heading, which shows capitals.
  expect(document.getSelection()?.toString()).toBe("RƠI");
  const lines = screenplay.element().children;
  expect([...lines].map((line) => line.textContent)).toEqual(["Mưa rơi"]);
  root.unmount();
  container.remove();
});
