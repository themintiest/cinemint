import { fileURLToPath, URL } from "node:url";

import eslint from "@eslint/js";
import { defineConfig, includeIgnoreFile } from "eslint/config";
import i18next from "eslint-plugin-i18next";
import reactHooks from "eslint-plugin-react-hooks";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import tseslint from "typescript-eslint";

const TEXT_ATTRIBUTES =
  "/^(alt|label|placeholder|title|aria-(label|description|placeholder|roledescription|valuetext))$/";

export default defineConfig(
  includeIgnoreFile(fileURLToPath(new URL(".gitignore", import.meta.url))),
  eslint.configs.recommended,
  {
    plugins: { "simple-import-sort": simpleImportSort },
    rules: {
      "simple-import-sort/imports": "error",
      "simple-import-sort/exports": "error",
    },
  },
  { files: ["*.ts"], extends: [tseslint.configs.recommended] },
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [
      tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat.recommended,
    ],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "ExportDefaultDeclaration",
          message: "Use a named export.",
        },
        {
          selector:
            "MemberExpression[object.type='MetaProperty'][property.name='glob']",
          message: "The dependency rules cannot see import.meta.glob.",
        },
        ...[
          "Literal[value=/[a-zÀ-ỹ]/i]",
          "TemplateLiteral:has(TemplateElement[value.raw=/[a-zÀ-ỹ]/i])",
        ].map((text) => ({
          // i18next/no-literal-string skips some of these attributes on HTML
          // and SVG tags. Keys passed to a function and compared values are fine.
          selector: `JSXAttribute[name.name=${TEXT_ATTRIBUTES}] ${text}:not(CallExpression *, BinaryExpression[operator=/^[!=]=/] > *, MemberExpression > *)`,
          message: "Use a translation key.",
        })),
      ],
    },
  },
  {
    files: ["src/**/*.tsx"],
    ignores: ["**/*.test.tsx"],
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        {
          // Also finds text in constants, state and helpers of a component.
          mode: "all",
          callees: { exclude: ["t", "Error", "getElementById"] },
          "should-validate-template": true,
          // By default words in capitals, such as "OK", are allowed too.
          words: { exclude: ["[0-9!-/:-@[-`{-~]+"] },
          message: "Use a translation key",
        },
      ],
    },
  },
);
