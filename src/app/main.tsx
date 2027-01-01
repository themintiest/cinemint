import "../shared/theme/theme.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";

import { createTranslations, supportedLanguage } from "../shared/i18n/i18n";
import { App } from "./app";
import { createAppServices } from "./composition";
import { showLanguage } from "./show-language";
import { turnOffWebviewMenu } from "./webview-menu";

turnOffWebviewMenu(window);

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

// The webview reports the display language of the system.
const services = await createAppServices(supportedLanguage(navigator.language));
const { settings } = services;
const translations = createTranslations(settings.getState().settings.language);
showLanguage(settings, translations, document.documentElement);

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={translations}>
      <App {...services} />
    </I18nextProvider>
  </StrictMode>,
);
