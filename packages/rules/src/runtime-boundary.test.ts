import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { technicalCatalog, ENGINE_VERSION, JURISDICTION_REGISTRY_VERSION } from "./index.js";

const root = new URL("../../../", import.meta.url);
const runtimeFiles = readdirSync(new URL("packages/rules/src/", root)).filter(
  (file) => file.endsWith(".ts") && !file.endsWith(".test.ts"),
);

describe("runtime and publication boundaries", () => {
  it("has no network, AI runtime, environment or implicit-clock calls in the rule engine", () => {
    const forbidden = new Set([
      "fetch",
      "WebSocket",
      "XMLHttpRequest",
      "process",
      "require",
      "globalThis",
      "eval",
      "Function",
    ]);
    for (const file of runtimeFiles) {
      const source = ts.createSourceFile(
        file,
        readFileSync(new URL(`packages/rules/src/${file}`, root), "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      const inspect = (node: ts.Node) => {
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
          const specifier = node.moduleSpecifier;
          if (specifier && ts.isStringLiteral(specifier))
            expect(
              specifier.text === "@site-compliance/shared" ||
                /^\.\/[a-z-]+\.js$/.test(specifier.text),
            ).toBe(true);
        }
        if (ts.isIdentifier(node))
          expect(forbidden.has(node.text), `${file}: forbidden ${node.text}`).toBe(false);
        if (ts.isCallExpression(node)) {
          expect(node.expression.kind).not.toBe(ts.SyntaxKind.ImportKeyword);
          expect(["Date.now", "Math.random"].includes(node.expression.getText(source))).toBe(false);
        }
        if (ts.isNewExpression(node) && node.expression.getText(source) === "Date")
          expect(node.arguments?.length).toBe(1);
        ts.forEachChild(node, inspect);
      };
      inspect(source);
    }
  });
  it("keeps runtime workspace dependencies on an explicit non-AI allowlist", () => {
    const allowed = new Set([
      "zod",
      "ipaddr.js",
      "next",
      "react",
      "react-dom",
      "@site-compliance/shared",
      "@site-compliance/rules",
      "@site-compliance/scanner-core",
      "@site-compliance/ui",
    ]);
    for (const folder of [
      "apps/web",
      "apps/worker",
      "packages/shared",
      "packages/rules",
      "packages/scanner-core",
      "packages/database",
      "packages/ui",
    ]) {
      const manifest: { dependencies?: Record<string, string> } = JSON.parse(
        readFileSync(new URL(`${folder}/package.json`, root), "utf8"),
      );
      for (const name of Object.keys(manifest.dependencies ?? {}))
        expect(allowed.has(name), `Unreviewed runtime dependency: ${name}`).toBe(true);
    }
  });
  it("locks the initial published meaning, including shared contracts and applicability", () => {
    const publication: {
      catalogVersion: string;
      engineVersion: string;
      registryVersion: string;
      sha256: string;
      files: string[];
    } = JSON.parse(readFileSync(new URL("packages/rules/publications/1.0.0.json", root), "utf8"));
    expect(technicalCatalog.version).toBe(publication.catalogVersion);
    expect(ENGINE_VERSION).toBe(publication.engineVersion);
    expect(JURISDICTION_REGISTRY_VERSION).toBe(publication.registryVersion);
    const hash = createHash("sha256");
    for (const file of publication.files) {
      hash.update(`${file}\n`);
      hash.update(
        readFileSync(fileURLToPath(new URL(file, root)), "utf8").replaceAll("\r\n", "\n"),
      );
    }
    expect(
      hash.digest("hex"),
      "Published semantics changed: create a reviewed new version; do not overwrite the release lock",
    ).toBe(publication.sha256);
  });
});
