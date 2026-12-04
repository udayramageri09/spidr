import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  { ignores: ["dist", "node_modules", "prisma/migrations"] },
  js.configs.recommended,
  {
    files: ["src/**/*.ts", "tests/**/*.ts"],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: __dirname,
      },
      globals: { ...globals.node },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-console": ["warn", { allow: ["error"] }],
    },
  },
  {
    files: ["*.config.ts", "*.config.mts"],
    extends: [...tseslint.configs.recommended],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    // The two deliberate, documented exceptions to "console.error only":
    // requestLogger.ts's request log line and server.ts's startup message.
    files: ["src/middleware/requestLogger.ts", "src/server.ts"],
    rules: {
      "no-console": "off",
    },
  },
  {
    // supertest's `res.body` is typed `any` by design -- integration tests
    // inspecting an HTTP response body are the one place this project accepts
    // that, rather than casting on every assertion.
    files: ["tests/integration/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
    },
  },
  {
    // graph/ must have ZERO imports from Prisma, Express, or any other
    // backend module (05-graph-algorithm-spec.md §2) -- it is a standalone,
    // pure algorithm module, independently testable with no database or HTTP
    // involved. This rule is a structural backstop for that requirement, not
    // a substitute for the module staying small enough to review by eye.
    files: ["src/graph/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              // "../*" alone only matches a single path segment up (e.g.
              // "../foo"); minimatch's "*" does not cross "/" boundaries, so
              // a multi-level escape like "../../config/prisma" would slip
              // through. "../**" matches any depth of parent traversal.
              group: ["../*", "../**"],
              message: "graph/ must have zero imports from outside this directory -- only relative imports within graph/ itself are allowed (05-graph-algorithm-spec.md §2).",
            },
          ],
          paths: [
            { name: "express", message: "graph/ must stay framework-free (05-graph-algorithm-spec.md §2)." },
            { name: "@prisma/client", message: "graph/ must stay database-free (05-graph-algorithm-spec.md §2)." },
          ],
        },
      ],
    },
  },
);
