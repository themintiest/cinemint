import "../shared/theme/theme.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";

import { setWindowTitle } from "../platform/tauri/window-title";
import { createTranslations, supportedLanguage } from "../shared/i18n/i18n";
import { App } from "./app";
import { turnOffWebviewMenu } from "./webview-menu";

turnOffWebviewMenu(window);

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

// The webview reports the display language of the system.
const language = supportedLanguage(navigator.language);
document.documentElement.lang = language;

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={createTranslations(language)}>
      <App setWindowTitle={setWindowTitle} />
    </I18nextProvider>
  </StrictMode>,
);
