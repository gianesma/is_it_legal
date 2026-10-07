import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig(
  globalIgnores([
    "**/node_modules/**",
    "**/dist/**",
    "**/.next/**",
    "**/.turbo/**",
    "**/coverage/**",
    "**/next-env.d.ts",
    // Superdesign session artifacts live in the repository-root .superdesign/ only:
    // generated bundles, tooling scripts and dumps of project sources. They are not
    // application code. The pattern is root-anchored (it contains a slash), so it
    // matches nothing else — no source, test, config or similarly named directory is
    // skipped, and ESLint keeps checking the whole real codebase.
    ".superdesign/**",
  ]),
  tseslint.configs.recommended,
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    extends: [nextVitals, nextTypescript],
    settings: { next: { rootDir: "apps/web/" } },
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@site-compliance/scanner-core/transport",
                "@site-compliance/scanner-core/transport/*",
                "@site-compliance/scanner-core/html",
                "@site-compliance/scanner-core/html/*",
              ],
              message:
                "Transport is reserved for scanner-core and the worker; never import it into the web app.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      // A leading underscore marks a parameter that exists only for arity or typing — the
      // `_init` of a `fetch` double, for instance. It is a deliberate omission, not an
      // oversight, so it does not fail the check.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
);
