# Graph Report - progetto  (2026-09-20)

## Corpus Check
- 133 files · ~67,536 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 4, .example 1, .css 1)

## Summary
- 1091 nodes · 1938 edges · 63 communities (56 shown, 7 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 61 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7a079491`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- transport/engine.ts
- packages_shared_dist_index
- parser.ts
- vitest
- web/package.json
- ScanRepository
- package.json
- domain.ts
- scanner-core/package.json
- database/package.json
- What You Must Do When Invoked
- scan-lifecycle.ts
- worker/package.json
- src/engine.test.ts
- evidence-index.test.ts
- compilerOptions
- tasks
- src/engine.ts
- documents.ts
- ui/package.json
- rules/package.json
- catalog.ts
- shared/package.json
- rules/src/index.ts
- compilerOptions
- scanner-core/src/index.ts
- shared/src/env.ts
- html.ts
- site-evidence-index.ts
- document-rules.test.ts
- document-corpus.test.ts
- domain.test.ts
- site-compliance-scanner
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- graphify reference: extra exports and benchmark
- rules/src/index.test.ts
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
- Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica
- graphify reference: GitHub clone and cross-repo merge
- graphify reference: transcribe video and audio
- extraction-spec.md

## God Nodes (most connected - your core abstractions)
1. `vitest` - 32 edges
2. `parseHtmlDocument()` - 25 edges
3. `SecureTransportError` - 21 edges
4. `compilerOptions` - 18 edges
5. `evaluateCatalog()` - 17 edges
6. `createTransport()` - 17 edges
7. `ScanRepository` - 15 edges
8. `createStaticHtmlCollector()` - 15 edges
9. `SecureHttpUrl` - 15 edges
10. `scripts` - 14 edges

## Surprising Connections (you probably didn't know these)
- `Flusso futuro e stato attuale` --references--> `ScanRepository`  [INFERRED]
  docs/architecture.md → packages/database/src/index.ts
- `Ciclo di vita asincrono offline` --references--> `createMemoryScanRepository()`  [INFERRED]
  README.md → packages/database/src/memory.ts
- `Trasporto HTTP e collector` --references--> `coverage()`  [INFERRED]
  README.md → packages/rules/src/document-evaluation.ts
- `MVP deterministico senza AI` --references--> `evaluateCatalog()`  [INFERRED]
  AGENTS.md → packages/rules/src/engine.ts
- `Pubblicazioni e replay` --references--> `evaluateCatalog()`  [INFERRED]
  docs/compliance-model.md → packages/rules/src/engine.ts

## Import Cycles
- None detected.

## Communities (63 total, 7 thin omitted)

### Community 0 - "transport/engine.ts"
Cohesion: 0.05
Nodes (58): harness(), job, DEFAULT_SCAN_LIMITS, DnsResolver, validateDestination(), validateRedirect(), collectorWithTransport(), createTransportEvidenceCollector() (+50 more)

### Community 1 - "packages_shared_dist_index"
Cohesion: 0.06
Nodes (58): sandbox, CreateJobResult, JobMutationResult, ScanClaim, createMemoryScanRepository(), mutate(), owned(), acquired() (+50 more)

### Community 2 - "parser.ts"
Cohesion: 0.08
Nodes (54): createStaticHtmlCollector(), HtmlCollectorDependencies, limitations, buildSiteEvidenceIndex(), isPage(), safeUrl(), packages_scanner_core_src_html_evidence_index_sitedocumentcandidate, packages_scanner_core_src_html_evidence_index_siteevidencecategory (+46 more)

### Community 3 - "vitest"
Cohesion: 0.06
Nodes (41): evaluateLocalFixture(), collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), env, runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture() (+33 more)

### Community 4 - "web/package.json"
Cohesion: 0.04
Nodes (41): config, dependencies, next, react, react-dom, @site-compliance/shared, @site-compliance/ui, devDependencies (+33 more)

### Community 5 - "ScanRepository"
Cohesion: 0.05
Nodes (33): Copertura e limiti, Evidenze HTML statiche 1.0.0, Modello di conformità, Selezione documentale multipagina, Versionamento e riproducibilità, Driver e configurazione, Idempotenza e acquisizione, Lease, ownership e crash (+25 more)

### Community 6 - "package.json"
Cohesion: 0.05
Nodes (39): devDependencies, eslint, eslint-config-next, prettier, turbo, @types/node, typescript, typescript-eslint (+31 more)

### Community 7 - "domain.ts"
Cohesion: 0.06
Nodes (31): Fatti, valutazioni e correzioni, ApplicabilityDecision, applicabilityDecisionSchema, catalogMetadata, CatalogRule, catalogRuleSchema, ConfidenceLevel, confidenceLevelSchema (+23 more)

### Community 8 - "scanner-core/package.json"
Cohesion: 0.07
Nodes (30): browser, node, dependencies, parse5, @site-compliance/database, @site-compliance/rules, @site-compliance/shared, exports (+22 more)

### Community 9 - "database/package.json"
Cohesion: 0.07
Nodes (28): dependencies, pg, @site-compliance/shared, devDependencies, @types/pg, exports, ./migrations, ./postgres (+20 more)

### Community 10 - "What You Must Do When Invoked"
Cohesion: 0.08
Nodes (24): For /graphify add and --watch, For /graphify query, For the commit hook and native CLAUDE.md integration, For --update and --cluster-only, /graphify, Honesty Rules, Interpreter guard for subcommands, Part A - Structural extraction for code files (+16 more)

### Community 11 - "scan-lifecycle.ts"
Cohesion: 0.11
Nodes (20): canonicalScanRequestSchema, compare(), deriveScanTerminalStatus(), idempotencyKeySchema, ManagedScanJob, managedScanJobSchema, messages, opaqueJobIdSchema (+12 more)

### Community 12 - "worker/package.json"
Cohesion: 0.10
Nodes (19): dependencies, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, devDependencies, tsx, @site-compliance/database, @site-compliance/shared (+11 more)

### Community 13 - "src/engine.test.ts"
Cohesion: 0.13
Nodes (18): JURISDICTION_GROUPS, SUPPORTED_COUNTRIES, check(), definition(), evidence(), input(), job, rule() (+10 more)

### Community 14 - "evidence-index.test.ts"
Cohesion: 0.16
Nodes (18): Application layer asincrono, Architettura, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, HTML statico: quarto incremento, Integrazione documentale 1.1.0, Motore deterministico e decisione: nessuna AI a runtime (+10 more)

### Community 15 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"
Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "src/engine.ts"
Cohesion: 0.21
Nodes (16): Flusso futuro e stato attuale, Applicabilità, tempo e verifiche manuali, Catalogo tecnico 1.0.0, groupCountries(), jurisdictionWarnings(), resolveApplicability(), defineCatalog(), evaluateDocumentCatalog() (+8 more)

### Community 18 - "documents.ts"
Cohesion: 0.16
Nodes (15): JURISDICTION_REGISTRY_VERSION, technicalCatalog, DOCUMENT_CATALOG_VERSION, DOCUMENT_SOURCE_REVIEW_DATE, documentRuleMetadata, index, input, ENGINE_VERSION (+7 more)

### Community 19 - "ui/package.json"
Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"
Cohesion: 0.12
Nodes (16): dependencies, @site-compliance/shared, import, types, exports, ./documents, files, @site-compliance/shared (+8 more)

### Community 21 - "catalog.ts"
Cohesion: 0.24
Nodes (14): RuleDefinition, RuleEvaluator, decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls, Facts (+6 more)

### Community 22 - "shared/package.json"
Cohesion: 0.12
Nodes (15): dependencies, ipaddr.js, zod, exports, files, name, private, scripts (+7 more)

### Community 23 - "rules/src/index.ts"
Cohesion: 0.26
Nodes (13): completePage(), coverage(), decision(), evaluateFormPrivacy(), evaluatePrivacyDiscovery(), isPage(), limits, Page (+5 more)

### Community 24 - "compilerOptions"
Cohesion: 0.14
Nodes (13): compilerOptions, incremental, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 25 - "scanner-core/src/index.ts"
Cohesion: 0.16
Nodes (11): packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule, assembleScanReport(), createScanJob(), EvidenceCollector (+3 more)

### Community 26 - "shared/src/env.ts"
Cohesion: 0.24
Nodes (12): base, database, databaseSsl, databaseUrl, parseDatabaseEnv(), parseEnv(), parsePostgresEnv(), parseTestDatabaseEnv() (+4 more)

### Community 27 - "html.ts"
Cohesion: 0.14
Nodes (12): count, DocumentCandidate, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData, htmlEvidenceDataSchema (+4 more)

### Community 28 - "site-evidence-index.ts"
Cohesion: 0.21
Nodes (11): documentCandidateSchema, references, SiteDocumentCandidate, siteDocumentCandidateSchema, SiteEvidenceCategory, siteEvidenceCategorySchema, SiteEvidenceIndex, siteEvidenceIndexSchema (+3 more)

### Community 29 - "document-rules.test.ts"
Cohesion: 0.21
Nodes (11): MVP deterministico senza AI, failure(), run(), check(), collect(), report(), request, collectOfflinePages() (+3 more)

### Community 30 - "document-corpus.test.ts"
Cohesion: 0.19
Nodes (9): applicableEu, collectedPrivacy, CORPUS_ORIGIN, CORPUS_TIME, documentCorpus, eu, privacyPage, packages_shared_dist_index_ruleevaluation (+1 more)

### Community 31 - "domain.test.ts"
Cohesion: 0.17
Nodes (11): complianceRuleSchema, riskLevelSchema, ruleEvaluationSchema, scanJobSchema, scanRequestSchema, evaluation, report, request (+3 more)

### Community 32 - "site-compliance-scanner"
Cohesion: 0.17
Nodes (11): Application layer e job, Collector HTML statico, Comandi dalla root, Convenzioni, graphify, Istruzioni locali dell'ambiente corrente, Obiettivo e limiti, Sicurezza dello scanner (+3 more)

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

### Community 40 - "rules/src/index.test.ts"
Cohesion: 0.22
Nodes (7): ruleCatalog, EvaluationContext, packages_rules_src_index_rulecatalog, context, evidence, rule, packages_shared_dist_index_compliancerule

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

### Community 56 - "Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica"
Cohesion: 0.50
Nodes (4): Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Corpus offline documentale, Pubblicazioni e replay, DocumentaryScenario

## Knowledge Gaps
- **476 isolated node(s):** `config`, `name`, `version`, `private`, `type` (+471 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 584 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `vitest` to `transport/engine.ts`, `packages_shared_dist_index`, `parser.ts`, `package.json`, `rules/src/index.test.ts`, `scan-terminal.test.ts`, `scan-lifecycle.ts`, `src/engine.test.ts`, `evidence-index.test.ts`, `documents.ts`, `scanner-core/src/index.ts`, `shared/src/env.ts`, `site-evidence-index.ts`, `document-rules.test.ts`, `document-corpus.test.ts`, `domain.test.ts`?**
  _High betweenness centrality (0.235) - this node is a cross-community bridge._
- **Why does `pg` connect `packages_shared_dist_index` to `database/package.json`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **What connects `config`, `name`, `version` to the rest of the system?**
  _476 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `transport/engine.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05362614913176711 - nodes in this community are weakly interconnected._
- **Should `packages_shared_dist_index` be split into smaller, more focused modules?**
  _Cohesion score 0.06484268125854993 - nodes in this community are weakly interconnected._
- **Should `parser.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07785547785547786 - nodes in this community are weakly interconnected._
- **Should `vitest` be split into smaller, more focused modules?**
  _Cohesion score 0.06464646464646465 - nodes in this community are weakly interconnected._