import { fileURLToPath, URL } from "node:url";

import eslint from "@eslint/js";
import { defineConfig, includeIgnoreFile } from "eslint/config";
import i18next from "eslint-plugin-i18next";
import reactHooks from "eslint-plugin-react-hooks";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import tseslint from "typescript-eslint";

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
        {
          // Attributes that i18next/no-literal-string does not check on HTML tags.
          selector:
            "JSXAttribute[name.name=/^(label|aria-(description|placeholder|roledescription|valuetext))$/] > Literal",
          message: "Use a translation key.",
        },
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
          mode: "jsx-only",
          "should-validate-template": true,
          // By default words in capitals, such as "OK", are allowed too.
          words: { exclude: ["[0-9!-/:-@[-`{-~]+"] },
          message: "Use a translation key",
        },
      ],
    },
  },
);
