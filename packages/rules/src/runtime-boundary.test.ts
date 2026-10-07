import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { technicalCatalog, ENGINE_VERSION, JURISDICTION_REGISTRY_VERSION } from "./index.js";
import { DOCUMENT_CATALOG_VERSION } from "./documents.js";
import { CONSENT_CATALOG_VERSION } from "./consent.js";
import { BUSINESS_CATALOG_VERSION } from "./business.js";
import { CONTACT_FORM_CATALOG_VERSION } from "./contact-form.js";

const root = new URL("../../../", import.meta.url);
const runtimeFiles = readdirSync(new URL("packages/rules/src/", root)).filter(
  (file) => file.endsWith(".ts") && !file.endsWith(".test.ts"),
);

describe("runtime and publication boundaries", () => {
  it("locks the documentary publication and detects a silent source mutation", () => {
    const publication: {
      catalogVersion: string;
      engineVersion: string;
      registryVersion: string;
      sha256: string;
      files: string[];
    } = JSON.parse(readFileSync(new URL("packages/rules/publications/1.1.0.json", root), "utf8"));
    expect(publication.catalogVersion).toBe(DOCUMENT_CATALOG_VERSION);
    expect(publication.engineVersion).toBe(ENGINE_VERSION);
    expect(publication.registryVersion).toBe(JURISDICTION_REGISTRY_VERSION);
    expect(publication.files).toEqual(
      expect.arrayContaining([
        "packages/rules/src/documents.ts",
        "packages/rules/src/document-evaluation.ts",
        "packages/shared/src/domain.ts",
        "packages/shared/src/html.ts",
        "packages/shared/src/site-evidence-index.ts",
        "packages/scanner-core/src/index.ts",
        "packages/scanner-core/src/html/evidence-index.ts",
      ]),
    );
    const digest = (mutate: boolean) => {
      const hash = createHash("sha256");
      for (const file of publication.files) {
        hash.update(`${file}\n`);
        hash.update(readFileSync(new URL(file, root), "utf8").replaceAll("\r\n", "\n"));
        if (mutate && file === "packages/rules/src/document-evaluation.ts")
          hash.update("changed semantics");
      }
      return hash.digest("hex");
    };
    expect(digest(false), "Published semantics changed: create a new reviewed version").toBe(
      publication.sha256,
    );
    expect(digest(true)).not.toBe(publication.sha256);
  });
  it("locks the additive consent publication and detects a silent source mutation", () => {
    const publication: {
      catalogVersion: string;
      engineVersion: string;
      registryVersion: string;
      sha256: string;
      files: string[];
    } = JSON.parse(readFileSync(new URL("packages/rules/publications/1.2.0.json", root), "utf8"));
    expect(publication.catalogVersion).toBe(CONSENT_CATALOG_VERSION);
    expect(publication.engineVersion).toBe(ENGINE_VERSION);
    expect(publication.registryVersion).toBe(JURISDICTION_REGISTRY_VERSION);
    expect(publication.files).toEqual(
      expect.arrayContaining([
        "packages/rules/src/consent.ts",
        "packages/rules/src/consent-evaluation.ts",
        "packages/rules/src/documents.ts",
        "packages/shared/src/consent-evidence.ts",
        "packages/shared/src/domain.ts",
        "packages/scanner-core/src/consent/index.ts",
      ]),
    );
    // The 1.1.0 surface is a byte-identical prefix: the previous lock keeps holding.
    const previous: { files: string[] } = JSON.parse(
      readFileSync(new URL("packages/rules/publications/1.1.0.json", root), "utf8"),
    );
    for (const file of previous.files) expect(publication.files).toContain(file);
    const digest = (mutate: boolean) => {
      const hash = createHash("sha256");
      for (const file of publication.files) {
        hash.update(`${file}\n`);
        hash.update(readFileSync(new URL(file, root), "utf8").replaceAll("\r\n", "\n"));
        if (mutate && file === "packages/rules/src/consent-evaluation.ts")
          hash.update("changed semantics");
      }
      return hash.digest("hex");
    };
    expect(digest(false), "Published semantics changed: create a new reviewed version").toBe(
      publication.sha256,
    );
    expect(digest(true)).not.toBe(publication.sha256);
  });
  it("locks the additive business publication and detects a silent source mutation", () => {
    const publication: {
      catalogVersion: string;
      engineVersion: string;
      registryVersion: string;
      sha256: string;
      files: string[];
    } = JSON.parse(readFileSync(new URL("packages/rules/publications/1.3.0.json", root), "utf8"));
    expect(publication.catalogVersion).toBe(BUSINESS_CATALOG_VERSION);
    expect(publication.engineVersion).toBe(ENGINE_VERSION);
    expect(publication.registryVersion).toBe(JURISDICTION_REGISTRY_VERSION);
    // The 1.3.0 lock covers only the new semantic surface: every earlier publication keeps
    // holding its own files, and none of their bytes or hashes changed.
    expect(publication.files).toEqual([
      "packages/shared/src/business-evidence.ts",
      "packages/rules/src/business.ts",
      "packages/rules/src/business-evaluation.ts",
      "packages/scanner-core/src/business/index.ts",
      "packages/scanner-core/src/business/evaluate.ts",
    ]);
    const digest = (mutate: boolean) => {
      const hash = createHash("sha256");
      for (const file of publication.files) {
        hash.update(`${file}\n`);
        hash.update(readFileSync(new URL(file, root), "utf8").replaceAll("\r\n", "\n"));
        if (mutate && file === "packages/rules/src/business-evaluation.ts")
          hash.update("changed semantics");
      }
      return hash.digest("hex");
    };
    expect(digest(false), "Published semantics changed: create a new reviewed version").toBe(
      publication.sha256,
    );
    expect(digest(true)).not.toBe(publication.sha256);
  });
  it("locks the additive contact-form publication and detects a silent source mutation", () => {
    const publication: {
      catalogVersion: string;
      engineVersion: string;
      registryVersion: string;
      sha256: string;
      files: string[];
    } = JSON.parse(readFileSync(new URL("packages/rules/publications/1.4.0.json", root), "utf8"));
    expect(publication.catalogVersion).toBe(CONTACT_FORM_CATALOG_VERSION);
    expect(publication.engineVersion).toBe(ENGINE_VERSION);
    expect(publication.registryVersion).toBe(JURISDICTION_REGISTRY_VERSION);
    // The 1.4.0 lock covers only the new semantic surface: every earlier publication keeps
    // holding its own files, and none of their bytes or hashes changed.
    expect(publication.files).toEqual([
      "packages/shared/src/contact-form-evidence.ts",
      "packages/rules/src/contact-form.ts",
      "packages/rules/src/contact-form-evaluation.ts",
      "packages/scanner-core/src/contact-form/index.ts",
      "packages/scanner-core/src/contact-form/evaluate.ts",
    ]);
    for (const version of ["1.1.0", "1.2.0", "1.3.0"] as const) {
      const previous: { files: string[] } = JSON.parse(
        readFileSync(new URL(`packages/rules/publications/${version}.json`, root), "utf8"),
      );
      expect(publication.files).not.toEqual(expect.arrayContaining(previous.files));
    }
    const digest = (mutate: boolean) => {
      const hash = createHash("sha256");
      for (const file of publication.files) {
        hash.update(`${file}\n`);
        hash.update(readFileSync(new URL(file, root), "utf8").replaceAll("\r\n", "\n"));
        if (mutate && file === "packages/rules/src/contact-form-evaluation.ts")
          hash.update("changed semantics");
      }
      return hash.digest("hex");
    };
    expect(digest(false), "Published semantics changed: create a new reviewed version").toBe(
      publication.sha256,
    );
    expect(digest(true)).not.toBe(publication.sha256);
  });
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
      "parse5",
      "pg",
      "next",
      "react",
      "react-dom",
      "@site-compliance/shared",
      "@site-compliance/database",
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
      for (const name of Object.keys(manifest.dependencies ?? {})) {
        // Local report PDF only: font/image/line-breaking codecs, no model/provider or network.
        // Keep it excluded from the scanner, worker and rule engine (docs/scan-report-flow.md).
        const webPdf = folder === "apps/web" && name === "pdfkit";
        // Web-only authentication: the pinned library, confined to apps/web/src/lib/auth, over the
        // shared PostgreSQL pool and without an ORM. No AI, no provider, no network at import.
        // Keep it excluded from the scanner, worker and rule engine (docs/authentication.md).
        const webAuth = folder === "apps/web" && name === "better-auth";
        // Web-only checkout: the provider's own browser library, loaded from its CDN by a dynamic
        // import only after a payment press and confined to apps/web/src/lib/scan-ui/checkout-overlay.ts.
        // No AI, no provider credential in the page, nothing fetched at import. Keep it excluded from
        // the scanner, worker and rule engine (docs/security.md).
        const webCheckout = folder === "apps/web" && name === "@paddle/paddle-js";
        expect(
          allowed.has(name) || webPdf || webAuth || webCheckout,
          `Unreviewed runtime dependency: ${name}`,
        ).toBe(true);
      }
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
        readFileSync(
          fileURLToPath(
            new URL(
              file === "packages/shared/src/domain.ts"
                ? "packages/rules/publications/1.0.0/domain.ts.snapshot"
                : file,
              root,
            ),
          ),
          "utf8",
        ).replaceAll("\r\n", "\n"),
      );
    }
    expect(
      hash.digest("hex"),
      "Published semantics changed: create a reviewed new version; do not overwrite the release lock",
    ).toBe(publication.sha256);
  });
});
