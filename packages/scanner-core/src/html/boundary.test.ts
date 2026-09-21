import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

describe("HTML runtime boundaries", () => {
  it("uses only the secure transport boundary, with no AI, browser or alternate network imports", () => {
    const directory = new URL("./", import.meta.url);
    const allowed = new Set([
      "node:crypto",
      "parse5",
      "@site-compliance/shared",
      "../index.js",
      "../security.js",
      "../transport/contracts.js",
      "../transport/index.js",
      "../transport/document.js",
      "../transport/collector.js",
      "./collector.js",
      "./business.js",
      "./candidates.js",
      "./consent.js",
      "./contact-form.js",
      "./parser.js",
      "./policy.js",
      "./robots.js",
      "./evidence-index.js",
    ]);
    for (const name of readdirSync(directory).filter(
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    )) {
      const source = ts.createSourceFile(
        name,
        readFileSync(new URL(name, directory), "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      function inspect(node: ts.Node) {
        if (
          (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        )
          expect(allowed.has(node.moduleSpecifier.text), node.moduleSpecifier.text).toBe(true);
        if (ts.isIdentifier(node))
          expect(
            [
              "fetch",
              "XMLHttpRequest",
              "WebSocket",
              "eval",
              "Function",
              "require",
              "process",
              "globalThis",
            ].includes(node.text),
          ).toBe(false);
        if (ts.isCallExpression(node))
          expect(node.expression.kind).not.toBe(ts.SyntaxKind.ImportKeyword);
        ts.forEachChild(node, inspect);
      }
      inspect(source);
    }
  });
  it("exposes HTML collection only under the Node condition; the main barrel uses only the pure index", () => {
    const manifest: { exports: Record<string, { browser?: null; node?: { import: string } }> } =
      JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
    expect(manifest.exports["./html"]).toMatchObject({
      browser: null,
      node: { import: "./dist/html/index.js" },
    });
    expect(readFileSync(new URL("../index.ts", import.meta.url), "utf8")).not.toMatch(
      /from ["']\.\/html\/(?:index|collector|parser)\.js/,
    );
  });
});
