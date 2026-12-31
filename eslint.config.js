import { fileURLToPath, URL } from "node:url";

import eslint from "@eslint/js";
import { defineConfig, includeIgnoreFile } from "eslint/config";
import i18next from "eslint-plugin-i18next";
import reactHooks from "eslint-plugin-react-hooks";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import tseslint from "typescript-eslint";

// Places where i18next/no-literal-string allows text. There, a string counts as
// text in any form when an attribute shows it, and otherwise when it starts with
// a capital or has Vietnamese letters, unlike "p-8 flex" or "scenes".
const ANY_TEXT = "/[a-zÀ-ỹ]/i";
const LIKELY_TEXT = "/^\\s*[A-ZÀ-Ỹ]|[À-ỹ]/";
const TEXT_PLACES = [
  [
    "JSXAttribute[name.name=/^(alt|label|placeholder|title|aria-(label|description|placeholder|roledescription|valuetext))$/]",
    ANY_TEXT,
  ],
  [
    "JSXAttribute[name.name!=/^(alt|label|placeholder|title|value|aria-.*)$/]",
    LIKELY_TEXT,
  ],
  ["TSEnumMember", LIKELY_TEXT],
  ["VariableDeclarator[id.name=/^[A-Z_]+$/]", LIKELY_TEXT],
  ["AssignmentPattern", LIKELY_TEXT],
];
// Attributes that show no text, also on an element passed as a prop, keys passed
// to `t`, and values that are only compared.
const NOT_TEXT =
  "JSXAttribute[name.name=/^(className|d|id|key|role|style|type)$/] *, CallExpression[callee.name='t'] *, CallExpression[callee.property.name='t'] *, NewExpression[callee.name='Error'] *, BinaryExpression[operator=/^[!=]=/] > *, MemberExpression > *, SwitchCase > *, Property > .key";

const literalText = TEXT_PLACES.flatMap(([place, text]) =>
  [
    `Literal[value=${text}]`,
    `TemplateLiteral:has(TemplateElement[value.raw=${text}])`,
  ].map((literal) => ({
    selector: `${place} ${literal}:not(${NOT_TEXT})`,
    message: "Use a translation key.",
  })),
);

// The key is fine, but a value for a placeholder is shown: t(key, { name: "Text" }).
for (const literal of [
  `Literal[value=${LIKELY_TEXT}]`,
  `TemplateLiteral:has(TemplateElement[value.raw=${LIKELY_TEXT}])`,
]) {
  literalText.push({
    selector: `CallExpression:matches([callee.name='t'], [callee.property.name='t']) > ObjectExpression ${literal}:not(CallExpression[callee.name='t'] CallExpression[callee.name='t'] *, BinaryExpression[operator=/^[!=]=/] > *, Property > .key)`,
    message: "Use a translation key.",
  });
}

const restrictedSyntax = [
  {
    selector: "ExportDefaultDeclaration",
    message: "Use a named export.",
  },
  {
    selector:
      "MemberExpression[object.type='MetaProperty'][property.name='glob']",
    message: "The dependency rules cannot see import.meta.glob.",
  },
];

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
      "no-restricted-syntax": ["error", ...restrictedSyntax],
    },
  },
  {
    files: ["src/**/*.tsx"],
    ignores: ["**/*.test.tsx"],
    plugins: { i18next },
    rules: {
      "no-restricted-syntax": ["error", ...restrictedSyntax, ...literalText],
      "i18next/no-literal-string": [
        "error",
        {
          // Also finds text in constants, state and helpers of a component.
          mode: "all",
          // By default text inside <Trans> is allowed, even without a key.
          "jsx-components": { exclude: [] },
          // By default text under a key in capitals is allowed.
          "object-properties": { exclude: [] },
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
