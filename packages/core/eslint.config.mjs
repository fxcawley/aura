import importPlugin from "eslint-plugin-import";
import tsParser from "@typescript-eslint/parser";

export default [
  {
    files: ["packages/core/src/**/*.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
      },
    },
    plugins: {
      import: importPlugin,
    },
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "fetch",
          message: "packages/core must not perform network requests.",
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@prisma/client",
              message: "packages/core must not access Prisma directly.",
            },
            {
              name: "@aura/db",
              message: "packages/core must not access database adapters.",
            },
            {
              name: "fs",
              message: "packages/core must not access the filesystem.",
            },
            {
              name: "node:fs",
              message: "packages/core must not access the filesystem.",
            },
            {
              name: "http",
              message: "packages/core must not make HTTP requests.",
            },
            {
              name: "node:http",
              message: "packages/core must not make HTTP requests.",
            },
          ],
          patterns: [
            {
              group: ["fs/*", "node:fs/*"],
              message: "packages/core must not access the filesystem.",
            },
            {
              group: ["http/*", "node:http/*"],
              message: "packages/core must not make HTTP requests.",
            },
          ],
        },
      ],
    },
  },
];
