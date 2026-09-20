# Graph Report - progetto (2026-09-20)

## Corpus Check

- 138 files · ~70,955 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 4, .example 1, .css 1)

## Summary

- 1156 nodes · 2065 edges · 74 communities (67 shown, 7 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 65 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `17f4e349`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- transport/engine.ts
- packages_shared_dist_index
- parser.ts
- worker/src/index.ts
- web/package.json
- site-compliance-scanner
- package.json
- domain.ts
- scanner-core/package.json
- database/package.json
- What You Must Do When Invoked
- scan-lifecycle.ts
- worker/package.json
- src/engine.test.ts
- evidence-index.ts
- compilerOptions
- tasks
- src/engine.ts
- documents.ts
- ui/package.json
- rules/package.json
- catalog.ts
- shared/package.json
- document-evaluation.ts
- compilerOptions
- scanner-core/src/index.ts
- shared/src/env.ts
- html.ts
- site-evidence-index.ts
- http-v1.ts
- html/collector.ts
- domain.test.ts
- scan-api-v1.ts
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- graphify reference: extra exports and benchmark
- rules/src/index.ts
- scan-terminal.test.ts
- Ambito del prodotto
- ui/tsconfig.json
- worker/tsconfig.json
- graphify reference: query, path, explain
- database/tsconfig.json
- rules/tsconfig.json
- MemorySocket
- scanner-core/tsconfig.json
- shared/tsconfig.json
- 001_scan_jobs.sql
- next-env.d.ts
- graphify reference: add a URL and watch a folder
- graphify reference: commit hook and native CLAUDE.md integration
- graphify reference: incremental update and cluster-only
- native.ts
- graphify reference: GitHub clone and cross-repo merge
- graphify reference: transcribe video and audio
- extraction-spec.md
- ScanRepository
- transport/engine.test.ts
- html/collector.test.ts
- layout.tsx
- runtime-boundary.test.ts
- document.test.ts
- dependencies
- devDependencies
- page.tsx
- scripts
- Confini e dipendenze

## God Nodes (most connected - your core abstractions)

1. `vitest` - 34 edges
2. `parseHtmlDocument()` - 25 edges
3. `SecureTransportError` - 21 edges
4. `compilerOptions` - 18 edges
5. `evaluateCatalog()` - 17 edges
6. `createTransport()` - 17 edges
7. `ScanRepository` - 15 edges
8. `createStaticHtmlCollector()` - 15 edges
9. `evaluateScanEvidence()` - 15 edges
10. `SecureHttpUrl` - 15 edges

## Surprising Connections (you probably didn't know these)

- `Valutazione offline, senza AI` --references--> `evaluateScanEvidence()` [INFERRED]
  README.md → packages/scanner-core/src/index.ts
- `Applicabilità, tempo e verifiche manuali` --references--> `TargetMarket` [INFERRED]
  docs/compliance-model.md → packages/shared/src/domain.ts
- `Flusso futuro e stato attuale` --references--> `ScanRepository` [INFERRED]
  docs/architecture.md → packages/database/src/index.ts
- `Ciclo di vita asincrono offline` --references--> `createMemoryScanRepository()` [INFERRED]
  README.md → packages/database/src/memory.ts
- `Catalogo tecnico 1.0.0` --references--> `defineCatalog()` [INFERRED]
  docs/compliance-model.md → packages/rules/src/catalog.ts

## Import Cycles

- None detected.

## Communities (74 total, 7 thin omitted)

### Community 0 - "transport/engine.ts"

Cohesion: 0.15
Nodes (22): collectorWithTransport(), createTransportEvidenceCollector(), limitations, ConnectionMetadata, FilteredResponseHeaders, messages, redactTransportUrl(), RETAINED_RESPONSE_HEADERS (+14 more)

### Community 1 - "packages_shared_dist_index"

Cohesion: 0.07
Nodes (58): sandbox, CreateJobResult, JobMutationResult, ScanClaim, createMemoryScanRepository(), mutate(), owned(), acquired() (+50 more)

### Community 2 - "parser.ts"

Cohesion: 0.17
Nodes (25): adjacent(), ancestor(), attr(), invisible(), parseHtmlDocument(), snippetOf(), suppressed, context (+17 more)

### Community 3 - "worker/src/index.ts"

Cohesion: 0.16
Nodes (19): evaluateLocalFixture(), collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), env, runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture() (+11 more)

### Community 4 - "web/package.json"

Cohesion: 0.14
Nodes (13): react, @site-compliance/shared, @types/react, name, private, type, version, postcss (+5 more)

### Community 5 - "site-compliance-scanner"

Cohesion: 0.04
Nodes (42): Application layer e job, Collector HTML statico, Comandi dalla root, Convenzioni, graphify, Istruzioni locali dell'ambiente corrente, Obiettivo e limiti, Sicurezza dello scanner (+34 more)

### Community 6 - "package.json"

Cohesion: 0.05
Nodes (41): devDependencies, eslint, eslint-config-next, prettier, turbo, @types/node, typescript, typescript-eslint (+33 more)

### Community 7 - "domain.ts"

Cohesion: 0.06
Nodes (32): Fatti, valutazioni e correzioni, ApplicabilityDecision, applicabilityDecisionSchema, catalogMetadata, CatalogRule, catalogRuleSchema, ConfidenceLevel, confidenceLevelSchema (+24 more)

### Community 8 - "scanner-core/package.json"

Cohesion: 0.07
Nodes (33): browser, browser, node, node, dependencies, parse5, @site-compliance/database, @site-compliance/rules (+25 more)

### Community 9 - "database/package.json"

Cohesion: 0.07
Nodes (28): dependencies, pg, @site-compliance/shared, devDependencies, @types/pg, exports, ./migrations, ./postgres (+20 more)

### Community 10 - "What You Must Do When Invoked"

Cohesion: 0.08
Nodes (24): For /graphify add and --watch, For /graphify query, For the commit hook and native CLAUDE.md integration, For --update and --cluster-only, /graphify, Honesty Rules, Interpreter guard for subcommands, Part A - Structural extraction for code files (+16 more)

### Community 11 - "scan-lifecycle.ts"

Cohesion: 0.11
Nodes (19): canonicalScanRequestSchema, compare(), deriveScanTerminalStatus(), idempotencyKeySchema, ManagedScanJob, managedScanJobSchema, messages, PublicScanError (+11 more)

### Community 12 - "worker/package.json"

Cohesion: 0.10
Nodes (19): dependencies, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, devDependencies, tsx, @site-compliance/database, @site-compliance/shared (+11 more)

### Community 13 - "src/engine.test.ts"

Cohesion: 0.21
Nodes (11): check(), definition(), evidence(), input(), job, rule(), packages_rules_src_index_definecatalog, packages_rules_src_index_evaluatecatalog (+3 more)

### Community 14 - "evidence-index.ts"

Cohesion: 0.06
Nodes (50): MVP deterministico senza AI, Application layer asincrono, Architettura, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, HTML statico: quarto incremento, Integrazione documentale 1.1.0 (+42 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "src/engine.ts"

Cohesion: 0.21
Nodes (15): Flusso futuro e stato attuale, Applicabilità, tempo e verifiche manuali, groupCountries(), JURISDICTION_GROUPS, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, evaluateCatalog() (+7 more)

### Community 18 - "documents.ts"

Cohesion: 0.25
Nodes (11): defineCatalog(), technicalCatalog, DOCUMENT_CATALOG_VERSION, DOCUMENT_SOURCE_REVIEW_DATE, documentRuleMetadata, evaluateDocumentCatalog(), index, input (+3 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.12
Nodes (16): dependencies, @site-compliance/shared, import, types, exports, ./documents, files, @site-compliance/shared (+8 more)

### Community 21 - "catalog.ts"

Cohesion: 0.22
Nodes (15): ruleCatalog, RuleDefinition, RuleEvaluator, decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls (+7 more)

### Community 22 - "shared/package.json"

Cohesion: 0.11
Nodes (18): dependencies, ipaddr.js, zod, exports, ./scan-api-v1, files, name, private (+10 more)

### Community 23 - "document-evaluation.ts"

Cohesion: 0.38
Nodes (10): completePage(), coverage(), decision(), evaluateFormPrivacy(), evaluatePrivacyDiscovery(), isPage(), limits, Page (+2 more)

### Community 24 - "compilerOptions"

Cohesion: 0.14
Nodes (13): compilerOptions, incremental, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 25 - "scanner-core/src/index.ts"

Cohesion: 0.16
Nodes (12): packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule, assembleScanReport(), createScanJob(), request (+4 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.24
Nodes (12): base, database, databaseSsl, databaseUrl, parseDatabaseEnv(), parseEnv(), parsePostgresEnv(), parseTestDatabaseEnv() (+4 more)

### Community 27 - "html.ts"

Cohesion: 0.14
Nodes (12): count, DocumentCandidate, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData, htmlEvidenceDataSchema (+4 more)

### Community 28 - "site-evidence-index.ts"

Cohesion: 0.21
Nodes (11): documentCandidateSchema, references, SiteDocumentCandidate, siteDocumentCandidateSchema, SiteEvidenceCategory, siteEvidenceCategorySchema, SiteEvidenceIndex, siteEvidenceIndexSchema (+3 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.06
Nodes (44): Errori pubblici, packages_database_dist_index_scanclaim, packages_database_dist_index_scanrepository, executor, request, setup(), mapCreateScanRequestV1(), mapScanApplicationErrorV1() (+36 more)

### Community 30 - "html/collector.ts"

Cohesion: 0.13
Nodes (21): createStaticHtmlCollector(), HtmlCollectorDependencies, limitations, packages_scanner_core_src_html_evidence_index_sitedocumentcandidate, packages_scanner_core_src_html_evidence_index_siteevidencecategory, packages_scanner_core_src_html_evidence_index_siteevidenceindex, emptyPageData(), HtmlPageContext (+13 more)

### Community 31 - "domain.test.ts"

Cohesion: 0.17
Nodes (11): complianceRuleSchema, riskLevelSchema, ruleEvaluationSchema, scanJobSchema, scanRequestSchema, evaluation, report, request (+3 more)

### Community 32 - "scan-api-v1.ts"

Cohesion: 0.10
Nodes (23): common, CreateScanBodyV1, createScanBodyV1Schema, CreateScanHeadersV1, createScanHeadersV1Schema, CreateScanResponseV1, createScanResponseV1Schema, problemResponse (+15 more)

### Community 33 - "compilerOptions"

Cohesion: 0.18
Nodes (10): compilerOptions, declaration, noEmit, outDir, rootDir, sourceMap, exclude, extends (+2 more)

### Community 34 - "compilerOptions"

Cohesion: 0.20
Nodes (9): compilerOptions, declaration, noEmit, outDir, rootDir, sourceMap, exclude, extends (+1 more)

### Community 35 - "compilerOptions"

Cohesion: 0.20
Nodes (9): compilerOptions, declaration, noEmit, outDir, rootDir, sourceMap, exclude, extends (+1 more)

### Community 36 - "compilerOptions"

Cohesion: 0.20
Nodes (9): compilerOptions, declaration, noEmit, outDir, rootDir, sourceMap, exclude, extends (+1 more)

### Community 37 - "compilerOptions"

Cohesion: 0.20
Nodes (9): compilerOptions, declaration, noEmit, outDir, rootDir, sourceMap, exclude, extends (+1 more)

### Community 38 - "compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, noEmit, outDir, rootDir, sourceMap, exclude, extends, ./tsconfig.json

### Community 39 - "graphify reference: extra exports and benchmark"

Cohesion: 0.22
Nodes (8): graphify reference: extra exports and benchmark, Step 6b - Wiki (only if --wiki flag), Step 7 - Neo4j export (only if --neo4j or --neo4j-push flag), Step 7a - FalkorDB export (only if --falkordb or --falkordb-push flag), Step 7b - SVG export (only if --svg flag), Step 7c - GraphML export (only if --graphml flag), Step 7d - MCP server (only if --mcp flag), Step 8 - Token reduction benchmark (only if total_words > 5000)

### Community 40 - "rules/src/index.ts"

Cohesion: 0.21
Nodes (9): EvaluationContext, packages_rules_src_index_rulecatalog, context, evidence, rule, packages_shared_dist_index_compliancerule, packages_shared_dist_index_complianceruleschema, packages_shared_dist_index_observedevidence (+1 more)

### Community 41 - "scan-terminal.test.ts"

Cohesion: 0.22
Nodes (6): evaluationOutcomeSchema, observedEvidenceSchema, scanReportSchema, summarizeEvaluations(), page, summary

### Community 42 - "Ambito del prodotto"

Cohesion: 0.25
Nodes (7): Ambito del prodotto, Ciclo di vita asincrono locale, Criteri per la prossima fase, Escluso, Incluso nella base attuale, Input e risultati previsti, Perimetro della raccolta HTML

### Community 43 - "ui/tsconfig.json"

Cohesion: 0.25
Nodes (7): compilerOptions, jsx, lib, noEmit, extends, include, ../../tsconfig.base.json

### Community 44 - "worker/tsconfig.json"

Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 45 - "graphify reference: query, path, explain"

Cohesion: 0.33
Nodes (5): For /graphify explain, For /graphify path, graphify reference: query, path, explain, Step 0 — Constrained query expansion (REQUIRED before traversal), Step 1 — Traversal

### Community 46 - "database/tsconfig.json"

Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 47 - "rules/tsconfig.json"

Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 49 - "scanner-core/tsconfig.json"

Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 50 - "shared/tsconfig.json"

Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 51 - "001_scan_jobs.sql"

Cohesion: 0.60
Nodes (4): scan_jobs, scan_jobs_queue, scan_jobs_recovery, schema_migrations

### Community 52 - "next-env.d.ts"

Cohesion: 0.50
Nodes (3): apps_web_next_dev_types_root_params_d, apps_web_next_dev_types_routes_d, NOTE: This file should not be edited

### Community 53 - "graphify reference: add a URL and watch a folder"

Cohesion: 0.50
Nodes (3): For /graphify add, For --watch, graphify reference: add a URL and watch a folder

### Community 54 - "graphify reference: commit hook and native CLAUDE.md integration"

Cohesion: 0.50
Nodes (3): For git commit hook, For native CLAUDE.md integration, graphify reference: commit hook and native CLAUDE.md integration

### Community 55 - "graphify reference: incremental update and cluster-only"

Cohesion: 0.50
Nodes (3): For --cluster-only, For --update (incremental re-extraction), graphify reference: incremental update and cluster-only

### Community 56 - "native.ts"

Cohesion: 0.12
Nodes (17): TlsMetadata, packages_scanner_core_src_transport_index_securehttpurl, connect(), noDataAsEmpty(), resolve(), mocks, sockets, tlsMetadata() (+9 more)

### Community 63 - "ScanRepository"

Cohesion: 0.14
Nodes (9): Driver e configurazione, Idempotenza e acquisizione, Lease, ownership e crash, Persistenza PostgreSQL dei job, Produzione futura, Revisione statica del 20 settembre 2026, Schema e migrazioni, Sviluppo locale e verifiche (+1 more)

### Community 64 - "transport/engine.test.ts"

Cohesion: 0.16
Nodes (7): execute(), DiscoveredPage, SecureHttpUrl, harness(), input(), response(), tls

### Community 65 - "html/collector.test.ts"

Cohesion: 0.24
Nodes (6): harness(), job, DEFAULT_SCAN_LIMITS, DnsResolver, validateDestination(), validateRedirect()

### Community 66 - "layout.tsx"

Cohesion: 0.18
Nodes (7): config, apps_web_src_app_globals, metadata, env, packages_shared_dist_index_parsewebenv, packages_shared_dist_index_product_name, next

### Community 67 - "runtime-boundary.test.ts"

Cohesion: 0.22
Nodes (8): JURISDICTION_REGISTRY_VERSION, ENGINE_VERSION, packages_rules_src_index_engine_version, packages_rules_src_index_jurisdiction_registry_version, packages_rules_src_index_technicalcatalog, root, runtimeFiles, ref_node_url

### Community 68 - "document.test.ts"

Cohesion: 0.29
Nodes (4): documentType(), fixture(), request, WireResponse

### Community 69 - "dependencies"

Cohesion: 0.33
Nodes (6): dependencies, next, react, react-dom, @site-compliance/shared, @site-compliance/ui

### Community 70 - "devDependencies"

Cohesion: 0.33
Nodes (6): devDependencies, postcss, tailwindcss, @tailwindcss/postcss, @types/react, @types/react-dom

### Community 71 - "page.tsx"

Cohesion: 0.33
Nodes (4): packages_shared_dist_index_audit_disclaimer, packages_ui_dist_index, packages_ui_dist_index_button, packages_ui_dist_index_field

### Community 72 - "scripts"

Cohesion: 0.40
Nodes (5): scripts, build, dev, start, typecheck

### Community 73 - "Confini e dipendenze"

Cohesion: 0.50
Nodes (4): Confini e dipendenze, Button(), Field(), ref_react

## Knowledge Gaps

- **494 isolated node(s):** `config`, `name`, `version`, `private`, `type` (+489 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 613 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `packages_shared_dist_index` to `transport/engine.ts`, `parser.ts`, `worker/src/index.ts`, `package.json`, `scan-lifecycle.ts`, `src/engine.test.ts`, `evidence-index.ts`, `documents.ts`, `scanner-core/src/index.ts`, `shared/src/env.ts`, `site-evidence-index.ts`, `http-v1.ts`, `domain.test.ts`, `scan-api-v1.ts`, `rules/src/index.ts`, `scan-terminal.test.ts`, `native.ts`, `transport/engine.test.ts`, `html/collector.test.ts`, `runtime-boundary.test.ts`, `document.test.ts`?**
  _High betweenness centrality (0.266) - this node is a cross-community bridge._
- **Why does `pg` connect `packages_shared_dist_index` to `database/package.json`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **What connects `config`, `name`, `version` to the rest of the system?**
  _494 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `transport/engine.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.14919354838709678 - nodes in this community are weakly interconnected._
- **Should `packages_shared_dist_index` be split into smaller, more focused modules?**
  _Cohesion score 0.06862745098039216 - nodes in this community are weakly interconnected._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.14285714285714285 - nodes in this community are weakly interconnected._
