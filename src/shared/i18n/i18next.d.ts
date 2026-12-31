import "i18next";

import type { resources } from "./i18n";

// Makes an unknown translation key a type error.
declare module "i18next" {
  interface CustomTypeOptions {
    resources: (typeof resources)["en"];
    strictKeyChecks: true;
  }
}
