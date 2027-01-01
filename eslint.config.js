import { fileURLToPath } from "node:url";

import { includeIgnoreFile } from "@eslint/compat";
import js from "@eslint/js";
import eslintReact from "@eslint-react/eslint-plugin";
import { defineConfig } from "eslint/config";
import {
  createTypeScriptImportResolver,
  defaultConditionNames,
} from "eslint-import-resolver-typescript";
import { importX } from "eslint-plugin-import-x";
import { default as jsdoc } from "eslint-plugin-jsdoc";
import globals from "globals";
import { default as tseslint } from "typescript-eslint";

const gitignorePath = fileURLToPath(new URL(".gitignore", import.meta.url));

export default defineConfig(
  includeIgnoreFile(gitignorePath, "Imported .gitignore patterns"),
  {
    name: "Generated GraphQL types",
    ignores: ["packages/core/src/graphql/generated/**"],
  },
  js.configs.recommended,

  {
    extends: [importX.flatConfigs.recommended, importX.flatConfigs.typescript],
    settings: {
      // Astro's virtual modules exist only inside its build, so no resolver can see them.
      "import-x/core-modules": ["astro:content"],
      "import-x/resolver-next": [
        createTypeScriptImportResolver({
          conditionNames: [
            /** Keep in sync with `tsconfig.base.json#customConditions` */
            "@stats/source",

            ...defaultConditionNames,
          ],
        }),
      ],
    },
    rules: {
      "import-x/consistent-type-specifier-style": ["error", "prefer-top-level"],
      "import-x/order": [
        "error",
        {
          groups: [
            "builtin",
            "external",
            "internal",
            "parent",
            "sibling",
            "index",
          ],
          alphabetize: {
            order: "asc",
            caseInsensitive: false,
          },
          named: { enabled: true, export: false },
          "newlines-between": "always",
        },
      ],
    },
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: "error",
      reportUnusedInlineConfigs: "error",
    },
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      "accessor-pairs": [
        "error",
        {
          getWithoutSet: false,
          setWithoutGet: true,
        },
      ],
      "block-scoped-var": "error",
      "consistent-return": "error",
      curly: "error",
      eqeqeq: ["error", "smart"],
      "no-alert": "error",
      "no-caller": "error",
      "no-warning-comments": [
        "error",
        {
          terms: ["TODO", "FIXME"],
          location: "start",
        },
      ],
      "no-unused-vars": "error",
      "no-use-before-define": "error",
      "object-shorthand": "error",
      "no-negated-condition": "error",
      "no-unneeded-ternary": "error",
    },
  },
  {
    name: "Browser code",
    files: ["apps/frontend/src/**"],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: ["**/*.{d.ts,ts,mts,tsx}"],
    extends: [
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      jsdoc.configs["flat/recommended-typescript-error"],
    ],
    rules: {
      "@typescript-eslint/array-type": ["error", { default: "generic" }],
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        {
          allowAny: false,
          allowBoolean: true, // for query parameters
          allowNever: false,
          allowNullish: false,
          allowNumber: true,
          allowRegExp: false,
        },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          args: "all",
          argsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/switch-exhaustiveness-check": ["error"],
      "@typescript-eslint/prefer-nullish-coalescing": [
        "error",
        { ignorePrimitives: { string: true } },
      ],
      "@typescript-eslint/dot-notation": [
        "error",
        { allowIndexSignaturePropertyAccess: true },
      ],

      "no-use-before-define": "off",
      "@typescript-eslint/no-use-before-define": "error",

      // TypeScript already checks these, and they are slow on large projects:
      "import-x/default": "off",
      "import-x/namespace": "off",
      "import-x/no-named-as-default-member": "off",
      "import-x/no-unresolved": "off",

      // Keep `@param props.x` doc names in sync with the destructured
      // parameters so they cannot silently drift on rename.
      "jsdoc/check-param-names": "error",

      // We don't need these, we have TypeScript.
      "jsdoc/require-jsdoc": "off",
      "jsdoc/require-param": "off",
      "jsdoc/require-param-description": "off",
      "jsdoc/require-returns": "off",
      "jsdoc/require-returns-description": "off",
      "jsdoc/require-property": "off",
      "jsdoc/require-property-description": "off",
      "jsdoc/require-yields": "off",

      // Purely cosmetic and contrary to the existing blank line between
      // description and tags.
      "jsdoc/tag-lines": "off",
    },
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
  },
  {
    files: ["apps/frontend/**/*.{ts,tsx}"],
    ...eslintReact.configs["recommended-type-checked"],
  },
);
