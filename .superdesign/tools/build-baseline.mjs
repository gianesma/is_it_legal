import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { build } from "../../node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild/lib/main.js";

const root = process.cwd();
const output = path.join(root, ".superdesign/tmp");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const req = createRequire(path.join(root, "apps/web/package.json"));
const source = `import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import HomePage from './apps/web/src/app/page.tsx';
import {ReportView} from './apps/web/src/lib/scan-ui/report-presenter.tsx';
import {buildPreviewResource} from './apps/web/src/lib/scan-ui/preview-fixture.ts';
import {SUPPORTED_COUNTRIES} from './apps/web/src/lib/scan-ui/countries.ts';
export const resource=buildPreviewResource();
resource.url='https://example.com'; resource.report.job.request.url='https://example.com';
for(const item of resource.report.evidence) item.sourceUrl='https://example.com';
export const countries=SUPPORTED_COUNTRIES;
export const home=renderToStaticMarkup(React.createElement(HomePage));
export const report=renderToStaticMarkup(React.createElement(ReportView,{resource,onReset:()=>{}}));`;
const bundle = path.join(output, "source-render.mjs");
await build({
  stdin: { contents: source, resolveDir: root, loader: "tsx" },
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  alias: {
    react: path.dirname(req.resolve("react/package.json")),
    "react-dom": path.dirname(req.resolve("react-dom/package.json")),
    "@site-compliance/ui": path.join(root, "packages/ui/src/index.tsx"),
  },
  plugins: [
    {
      name: "offline-preview-boundary",
      setup(api) {
        api.onLoad({ filter: /scan-ui[\\/]client\.ts$/ }, () => ({
          contents: "export const readScan=()=>{}; export const submitScan=()=>{};",
          loader: "ts",
        }));
        api.onLoad({ filter: /scan-ui[\\/]polling\.ts$/ }, () => ({
          contents: "export const watchScan=()=>{};",
          loader: "ts",
        }));
      },
    },
  ],
  banner: {
    js: "import {createRequire as __sdCreateRequire} from 'node:module'; const require=__sdCreateRequire(import.meta.url);",
  },
});
const rendered = await import(pathToFileURL(bundle).href);
const session = JSON.parse(read(".superdesign/session.json"));
let anchorCount = 0;
const anchors = (html) => html.replace(/<a\s/g, () => `<a id="source-link-${++anchorCount}" `);
let home = anchors(rendered.home);
home = home.replace(
  /<svg viewBox="0 0 16 16" class="h-4 w-4 text-indigo-600"[^>]*>[\s\S]*?<\/svg>/,
  `<img src="${session.brandAssets.logo.url}" class="h-4 w-4" alt="" aria-hidden="true">`,
);
home = home.replace(
  '<section id="servizio"',
  '<div id="prototype-report" aria-live="polite"></div><section id="servizio"',
);
const report = anchors(rendered.report);
const css = read("apps/web/src/app/globals.css")
  .replace(/^@import.*$/m, "")
  .replace(/^@source.*$/m, "")
  .replace("var(--font-inter),", "Inter,");
const states = [
  ["idle", "Form"],
  ["submitting", "Invio"],
  ["queued", "In coda"],
  ["validating_target", "Verifica della destinazione"],
  ["collecting_evidence", "Raccolta delle osservazioni"],
  ["evaluating", "Valutazione dei controlli"],
  ["finalizing", "Finalizzazione del report"],
  ["disabled", "Servizio disabilitato"],
  ["unavailable", "Servizio non disponibile"],
  ["timeout", "Attesa prolungata"],
  ["not_found", "Non disponibile"],
  ["partial", "Report parziale"],
  ["completed", "Report completato"],
  ["failed", "Fallita"],
];
const data = JSON.stringify({
  countries: rendered.countries,
  resource: rendered.resource,
  report,
  states,
}).replace(/</g, "\\u003c");
const script = read(".superdesign/tools/baseline-interactions.js");
const html = `<!DOCTYPE html><html lang="it"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Interfaccia corrente — riproduzione dai sorgenti</title><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet"><script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script><style type="text/tailwind">${css}</style><style>body{font-family:Inter,sans-serif}button,input,select{font:inherit}#preview-toolbar{padding:10px 16px;border-bottom:1px solid #e4e4e7;background:#fafafa;font:12px Inter,sans-serif;display:flex;gap:12px;align-items:center;flex-wrap:wrap}#preview-state{min-height:44px;max-width:100%;border:1px solid #d4d4d8;border-radius:6px;background:white;padding:6px}#preview-toolbar label{font-weight:600}[hidden]{display:none!important}@media(max-width:400px){header{flex-wrap:wrap}summary{flex-wrap:wrap}}@media print{#preview-toolbar{display:none!important}}</style></head><body><div id="preview-root"><aside id="preview-toolbar" class="no-print"><label for="preview-state">Stati anteprima · dati dimostrativi</label><select id="preview-state">${states.map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}</select><span>Nessuna scansione reale</span></aside>${home}<script>const SD_DATA=${data};\n${script}</script></div></body></html>`;
fs.writeFileSync(path.join(output, "baseline-corrected.html"), html);
console.log(
  JSON.stringify({
    bytes: Buffer.byteLength(html),
    countries: rendered.countries.length,
    rules: rendered.resource.report.evaluations.length,
    exactLogo: home.includes(session.brandAssets.logo.url),
    sourceDerived: true,
  }),
);
