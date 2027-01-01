import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";

import { createTranslations } from "../i18n/i18n";
import { ShortcutLabel } from "./shortcut-label";

test.each([
  ["Ctrl-e", "Ctrl+E"],
  ["Ctrl-Shift-s", "Ctrl+Shift+S"],
  ["Cmd-s", "⌘S"],
  ["Cmd-Shift-s", "⇧⌘S"],
  ["F12", "F12"],
])("%s is shown as %s", (shortcut, text) => {
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={createTranslations("vi")}>
      <ShortcutLabel shortcut={shortcut} />
    </I18nextProvider>,
  );
  expect(markup).toContain(`>${text}</kbd>`);
});
