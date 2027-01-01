import "../shared/theme/theme.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";

import { openSettings } from "../features/settings";
import { tauriSettingsStore } from "../platform/tauri/settings-store";
import { setWindowTitle } from "../platform/tauri/window-title";
import { createTranslations, supportedLanguage } from "../shared/i18n/i18n";
import { App } from "./app";
import { showLanguage } from "./show-language";
import { turnOffWebviewMenu } from "./webview-menu";

turnOffWebviewMenu(window);

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

const settings = await openSettings(tauriSettingsStore, {
  // The webview reports the display language of the system.
  language: supportedLanguage(navigator.language),
});
const translations = createTranslations(settings.getState().settings.language);
showLanguage(settings, translations, document.documentElement);

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={translations}>
      <App setWindowTitle={setWindowTitle} settings={settings} />
    </I18nextProvider>
  </StrictMode>,
);
