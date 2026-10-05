# Graph Report - progetto (2026-10-05)

## Corpus Check

- 302 files · ~205,327 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 17 file(s) not represented in the graph (top: (none) 5, .woff2 4, .example 3)

## Summary

- 2592 nodes · 5277 edges · 172 communities (134 shown, 38 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 157 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `a79029c0`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- worker/src/index.ts
- postgres.ts
- preflight.ts
- run-once.ts
- web/package.json
- site-compliance-scanner
- package.json
- domain.ts
- scanner-core/package.json
- database/package.json
- What You Must Do When Invoked
- contact-form-evidence.ts
- worker/package.json
- quota-contract.ts
- evaluateScanEvidence
- compilerOptions
- tasks
- scan-api.test.ts
- contact-form/contact-form.test.ts
- ui/package.json
- rules/package.json
- integration/retention.test.ts
- zod
- document-evaluation.ts
- compilerOptions
- scanner-core/src/index.ts
- shared/src/env.ts
- packages_shared_dist_index_observedevidence
- site-compliance-scanner
- http-v1.ts
- native.test.ts
- parser.ts
- scan-api-v1.ts
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- compilerOptions
- graphify reference: extra exports and benchmark
- business-evidence.ts
- report-view.ts
- Ambito del prodotto
- ui/tsconfig.json
- worker/tsconfig.json
- graphify reference: query, path, explain
- database/tsconfig.json
- rules/tsconfig.json
- application/index.ts
- scanner-core/tsconfig.json
- shared/tsconfig.json
- 001_scan_jobs.sql
- apps_web_next_dev_types_root_params_d
- graphify reference: add a URL and watch a folder
- graphify reference: commit hook and native CLAUDE.md integration
- graphify reference: incremental update and cluster-only
- build-baseline.mjs
- graphify reference: GitHub clone and cross-repo merge
- graphify reference: transcribe video and audio
- extraction-spec.md
- one-shot.ts
- html/business.ts
- src/business.ts
- Layout & Structure
- loop.test.ts
- html.ts
- Sicurezza dello scanner HTTP
- preview-fixture.ts
- summary.test.ts
- business/index.ts
- Modello di conformità
- html/collector.ts
- parseHtmlDocument
- html/index.ts
- Persistenza PostgreSQL dei job
- scan-api.ts
- daemon.ts
- html/consent.ts
- report-presenter.tsx
- consent-evidence.ts
- e2e-smoke.test.ts
- business-evaluation.ts
- compose.ts
- scan-flow.test.tsx
- robots.ts
- consent/consent.test.ts
- contact-form-evaluation.ts
- crawler-etiquette.test.ts
- src/consent.ts
- Runbook operativo
- policy.ts
- memory.ts
- src/contact-form.ts
- app/page.tsx
- renderReportPdf
- html/collector.test.ts
- execute
- src/engine.ts
- Contratto HTTP scansioni v1
- packages_shared_dist_index
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- contracts.ts
- market-selector.tsx
- ScanRepository
- baseline-interactions.js
- ref_node_crypto
- src/engine.test.ts
- observability.ts
- ready/route.ts
- src/evaluate.ts
- contact-form/index.ts
- index.tsx
- business/business.test.ts
- transport/engine.ts
- polling.ts
- web/AGENTS.md
- packages_ui_dist_index_badge
- packages_ui_dist_index_card
- packages_ui_dist_index_section
- packages_ui_dist_index_steps
- packages_ui_dist_index_appheader
- packages_ui_dist_index_auditrow
- packages_ui_dist_index_audittone
- packages_ui_dist_index_coveragenotice
- packages_ui_dist_index_metric
- packages_ui_dist_index_panel
- packages_ui_dist_index_phasetimeline
- packages_ui_dist_index_recommendationlist
- packages_ui_dist_index_sectionheading
- packages_ui_dist_index_segmentedfilter
- packages_ui_dist_index_statusindicator
- packages_ui_dist_index_toolbar
- Extractable reusable UI patterns
- ScanApiPoolEntry
- report-pdf-handler.ts
- site-compliance-scanner — fresh exploration
- pdf/README.md
- Existing functional states and display data
- Shared UI component ground truth
- Shared layouts
- Theme ground truth
- save-neo-pending.mjs
- Complete local dependency trees
- Routes and rendered branches
- save-resume.mjs
- .superdesign/README.md
- packages_database_src_preflight_migration
- evidence-index.ts
- report-pdf.test.ts
- fonts/README.md
- apps_web_src_app_neo_preview_preview_module
- packages_ui_dist_index_phasechips
- packages_ui_dist_index_progresstrack
- report-pdf.ts
- ticker-band.tsx
- contact-form-corpus.test.ts
- production-surface.test.ts
- Architettura
- ref_node_path
- devDependencies
- dependencies
- parser.test.ts
- scripts
- ticker-band.test.tsx
- evidence-index.test.ts
- validatePdfValue

## God Nodes (most connected - your core abstractions)

1. `parseHtmlDocument()` - 61 edges
2. `stableCompare()` - 27 edges
3. `evaluateCatalog()` - 26 edges
4. `renderReportPdf()` - 25 edges
5. `SecureHttpUrl` - 24 edges
6. `SecureTransportError` - 23 edges
7. `buildSiteEvidenceIndex()` - 22 edges
8. `sha256()` - 22 edges
9. `createPostgresScanRepository()` - 21 edges
10. `collectConsent()` - 20 edges

## Surprising Connections (you probably didn't know these)

- `1.3 PostgreSQL` --references--> `createPostgresPool()` [INFERRED]
  docs/deployment.md → packages/database/src/postgres-pool.ts
- `Coordinamento distribuito per origine` --references--> `originKeySha256()` [INFERRED]
  AGENTS.md → packages/database/src/quotas.ts
- `Coordinamento distribuito per origine` --references--> `originKeySha256()` [INFERRED]
  docs/security.md → packages/database/src/quotas.ts
- `4. Verifica di `/api/health/live`e`/api/health/ready`` --references--> `unavailable()` [INFERRED]
  docs/runbook.md → packages/rules/src/technical.ts
- `Catalogo 1.3.0 e baseline aziendale statica` --references--> `buildBusinessEvidenceIndex()` [INFERRED]
  docs/architecture.md → packages/scanner-core/src/business/index.ts

## Import Cycles

- None detected.

## Communities (172 total, 38 thin omitted)

### Community 0 - "worker/src/index.ts"

Cohesion: 0.13
Nodes (16): evaluateLocalFixture(), createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions (+8 more)

### Community 1 - "postgres.ts"

Cohesion: 0.28
Nodes (9): parseOriginLeaseOptions(), checkScanDatabaseReadiness(), parseScanRetentionConfig(), runScanRetention(), ScanRetentionConfig, ScanRetentionOutcome, base, value() (+1 more)

### Community 2 - "preflight.ts"

Cohesion: 0.13
Nodes (23): Migration, area(), checkMigrationExpectations(), checkPublications(), examplesMode, rootDir, envString(), EXAMPLE_FILES (+15 more)

### Community 3 - "run-once.ts"

Cohesion: 0.36
Nodes (8): runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture(), packages_database_dist_index, packages_database_dist_index_creatememoryscanrepository, packages_scanner_core_dist_application_index_d, packages_scanner_core_dist_application_index_d_createscanapplication

### Community 4 - "web/package.json"

Cohesion: 0.11
Nodes (18): react, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, @types/react, vitest, name, private (+10 more)

### Community 5 - "site-compliance-scanner"

Cohesion: 0.13
Nodes (15): Application layer e job, Buona condotta del crawler, Collector HTML statico, Comandi dalla root, Convenzioni, Coordinamento distribuito per origine, graphify, Health, readiness e osservabilità (+7 more)

### Community 6 - "package.json"

Cohesion: 0.05
Nodes (43): devDependencies, eslint, eslint-config-next, prettier, turbo, @types/node, typescript, typescript-eslint (+35 more)

### Community 7 - "domain.ts"

Cohesion: 0.05
Nodes (46): Fatti, valutazioni e correzioni, ApplicabilityDecision, applicabilityDecisionSchema, catalogMetadata, CatalogRule, catalogRuleSchema, complianceRuleSchema, ConfidenceLevel (+38 more)

### Community 8 - "scanner-core/package.json"

Cohesion: 0.05
Nodes (48): browser, browser, node, types, node, types, browser, node (+40 more)

### Community 9 - "database/package.json"

Cohesion: 0.06
Nodes (31): dependencies, pg, @site-compliance/shared, devDependencies, @types/pg, exports, ./migrations, ./postgres (+23 more)

### Community 10 - "What You Must Do When Invoked"

Cohesion: 0.08
Nodes (24): For /graphify add and --watch, For /graphify query, For the commit hook and native CLAUDE.md integration, For --update and --cluster-only, /graphify, Honesty Rules, Interpreter guard for subcommands, Part A - Structural extraction for code files (+16 more)

### Community 11 - "contact-form-evidence.ts"

Cohesion: 0.04
Nodes (47): CONTACT_FORM_COLLECTION_LIMITS, CONTACT_FORM_INDEX_PRIORITY, ContactActionRelation, contactActionRelationSchema, ContactAntiAutomationSignal, contactAntiAutomationSignalSchema, ContactAriaAssociation, contactAriaAssociationSchema (+39 more)

### Community 12 - "worker/package.json"

Cohesion: 0.09
Nodes (21): dependencies, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, devDependencies, tsx, @site-compliance/database, @site-compliance/scanner-core (+13 more)

### Community 13 - "quota-contract.ts"

Cohesion: 0.23
Nodes (11): build(), sandbox, row(), ScanQuotaLimits, job(), originB(), QUOTA_BASE_LIMITS, quotaContract() (+3 more)

### Community 14 - "evaluateScanEvidence"

Cohesion: 0.09
Nodes (24): MVP deterministico senza AI, Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Corpus offline documentale, Pubblicazioni e replay, job(), failure(), outcome(), run() (+16 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "scan-api.test.ts"

Cohesion: 0.13
Nodes (12): correlationIdFor(), MAX_SCAN_API_BODY_BYTES, SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS, differentBody, makeApplication(), makeHandlers(), postgresPoolMock, queuedJob (+4 more)

### Community 18 - "contact-form/contact-form.test.ts"

Cohesion: 0.20
Nodes (18): accesso(), ambiguousComplete(), combined(), contatti(), evaluate(), evaluatedJob(), getForm(), home() (+10 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.08
Nodes (25): import, types, import, types, import, types, dependencies, @site-compliance/shared (+17 more)

### Community 21 - "integration/retention.test.ts"

Cohesion: 0.13
Nodes (19): base, completeOld(), failOld(), hoursAgo(), repository, sandbox, CreateJobResult, JobMutationResult (+11 more)

### Community 22 - "zod"

Cohesion: 0.11
Nodes (18): dependencies, ipaddr.js, zod, exports, ./scan-api-v1, files, name, private (+10 more)

### Community 23 - "document-evaluation.ts"

Cohesion: 0.36
Nodes (11): documentaryDefinition(), documentaryDefinition(), completePage(), coverage(), decision(), evaluateFormPrivacy(), evaluatePrivacyDiscovery(), isPage() (+3 more)

### Community 24 - "compilerOptions"

Cohesion: 0.14
Nodes (13): compilerOptions, incremental, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 25 - "scanner-core/src/index.ts"

Cohesion: 0.18
Nodes (11): packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule, assembleScanReport(), createScanJob(), request (+3 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.06
Nodes (38): 1.1 Web — Next.js (App Router), 1.2 Worker — processo Node persistente, 1.3 PostgreSQL, 1.4 Comandi di manutenzione, 1.5 Strumenti locali (mai in produzione), 1. Topologia risultante, 2. Ordine corretto di migrazione e avvio, 3. Porte e probe (+30 more)

### Community 27 - "packages_shared_dist_index_observedevidence"

Cohesion: 0.12
Nodes (24): ruleCatalog, EvaluationContext, packages_rules_src_index_rulecatalog, RuleEvaluator, context, evidence, rule, decision() (+16 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (10): Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner, Trasporto HTTP e collector (+2 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.11
Nodes (26): mapCreateScanRequestV1(), mapScanApplicationErrorV1(), mapScanDependencyUnavailableV1(), mapScanPayloadTooLargeV1(), Operation, presentCreateScanResultV1(), presentReadScanResultV1(), presentScanV1() (+18 more)

### Community 30 - "native.test.ts"

Cohesion: 0.17
Nodes (6): createSecureHttpTransport(), packages_scanner_core_src_transport_index_securehttpurl, MemorySocket, mocks, sockets, ref_node_tls

### Community 31 - "parser.ts"

Cohesion: 0.09
Nodes (37): ancestorIn(), attr(), BusinessCategory, BusinessCounter, CHECKBOX_ROLES, collectConsent(), ConsentActionElement, ConsentCollection (+29 more)

### Community 32 - "scan-api-v1.ts"

Cohesion: 0.06
Nodes (43): common, CreateScanBodyV1, createScanBodyV1Schema, CreateScanHeadersV1, createScanHeadersV1Schema, CreateScanResponseV1, createScanResponseV1Schema, problemResponse (+35 more)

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

### Community 40 - "business-evidence.ts"

Cohesion: 0.05
Nodes (39): BUSINESS_COLLECTION_LIMITS, BUSINESS_INDEX_PRIORITY, BusinessAddressComponent, businessAddressComponentSchema, BusinessAddressSignal, businessAddressSignalSchema, BusinessCandidateSource, businessCandidateSourceSchema (+31 more)

### Community 41 - "report-view.ts"

Cohesion: 0.08
Nodes (35): JURISDICTION_LABELS, LIMITATION_ENTRIES, LIMITATION_SOURCE, LocalizedLimitation, localizeLimitations(), NOT_OBSERVED_STATIC_NOTE, NOT_OBSERVED_STATIC_RULES, RULE_PRESENTATION (+27 more)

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

### Community 48 - "application/index.ts"

Cohesion: 0.12
Nodes (17): packages_database_dist_index_repositoryunavailableerror, packages_database_dist_index_scanclaim, packages_database_dist_index_scanrepository, executor, request, setup(), createScanApplication(), sanitizeScanFailure() (+9 more)

### Community 49 - "scanner-core/tsconfig.json"

Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 50 - "shared/tsconfig.json"

Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 51 - "001_scan_jobs.sql"

Cohesion: 0.60
Nodes (4): scan_jobs, scan_jobs_queue, scan_jobs_recovery, schema_migrations

### Community 53 - "graphify reference: add a URL and watch a folder"

Cohesion: 0.50
Nodes (3): For /graphify add, For --watch, graphify reference: add a URL and watch a folder

### Community 54 - "graphify reference: commit hook and native CLAUDE.md integration"

Cohesion: 0.50
Nodes (3): For git commit hook, For native CLAUDE.md integration, graphify reference: commit hook and native CLAUDE.md integration

### Community 55 - "graphify reference: incremental update and cluster-only"

Cohesion: 0.50
Nodes (3): For --cluster-only, For --update (incremental re-extraction), graphify reference: incremental update and cluster-only

### Community 56 - "build-baseline.mjs"

Cohesion: 0.11
Nodes (14): node_modules_pnpm_esbuild_0_28_2_node_modules_esbuild_lib_main, node_modules_pnpm_esbuild_0_28_2_node_modules_esbuild_lib_main_build, ref_node_module, bundle, css, data, home, output (+6 more)

### Community 63 - "one-shot.ts"

Cohesion: 0.09
Nodes (36): assertOneShotGuards(), createAllowlistRestrictedTransport(), dryRunOneShot(), end(), loadOneShotAllowlist(), normalizeOneShotHostname(), ONE_SHOT_CATALOG_VERSION, ONE_SHOT_LIMITS (+28 more)

### Community 64 - "html/business.ts"

Cohesion: 0.09
Nodes (36): sorted(), sorted(), BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation (+28 more)

### Community 65 - "src/business.ts"

Cohesion: 0.13
Nodes (25): BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, businessRuleMetadata, businessSources(), consentDefinition(), businessIndex, index, input() (+17 more)

### Community 66 - "Layout & Structure"

Cohesion: 0.08
Nodes (23): Authentic content mapping — the ONLY deviations from original spec, Authority and scope, Browser Mockup Dashboard, Feature Grid, Final CTA & Footer, Hero Section, How It Works, Layout & Structure (+15 more)

### Community 67 - "loop.test.ts"

Cohesion: 0.13
Nodes (16): backoff(), OwnershipLostError, processClaim(), runWorkerLoop(), execute(), Harness, makeLogger(), makeSleep() (+8 more)

### Community 68 - "html.ts"

Cohesion: 0.09
Nodes (24): count, DocumentCandidate, documentCandidateSchema, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData (+16 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.14
Nodes (14): Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine implementato, Confine PostgreSQL, Coordinamento distribuito per origine, DNS, pinning e TLS, Health check, readiness e osservabilità, Job applicativi ed errori pubblici (+6 more)

### Community 70 - "preview-fixture.ts"

Cohesion: 0.13
Nodes (15): PreviewPage(), PreviewReportClient(), report(), CorrectionPrompt(), copy(), buildPreviewResource(), JURISDICTIONS, LIMITATIONS (+7 more)

### Community 71 - "summary.test.ts"

Cohesion: 0.13
Nodes (20): jurisdictionLabel(), CONFIDENCE_LABELS, FindingView, isTerminalScan(), OUTCOME_LABELS, RISK_LABELS, RuleRowView, SCAN_PHASE_LABELS (+12 more)

### Community 72 - "business/index.ts"

Cohesion: 0.15
Nodes (16): packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, evaluateBusinessScanEvidence(), buildBusinessEvidenceIndex(), categoryOf(), collectedPages(), Draft, draftOf() (+8 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.29
Nodes (7): Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Modello di conformità, Selezione documentale multipagina, Versionamento e riproducibilità, ComplianceRule

### Community 74 - "html/collector.ts"

Cohesion: 0.11
Nodes (21): HTML statico: quarto incremento, Parser scelto e limiti, HtmlCollectorDependencies, limitations, DiscoveredPage, ParsedHtmlPage, FetchRobotsDependencies, RobotsPolicy (+13 more)

### Community 75 - "parseHtmlDocument"

Cohesion: 0.20
Nodes (18): parseEvidence(), parseEvidence(), parse(), parse(), page(), adjacent(), ancestor(), collectBusiness() (+10 more)

### Community 76 - "html/index.ts"

Cohesion: 0.12
Nodes (27): ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES, CONTACT_FORM_VOCABULARY, ContactCheckboxObservation, contactCheckboxPurpose(), contactFieldCategory() (+19 more)

### Community 77 - "Persistenza PostgreSQL dei job"

Cohesion: 0.17
Nodes (12): Quote distribuite sulla creazione, clientScopeHash(), Driver e configurazione, Idempotenza e acquisizione, Persistenza PostgreSQL dei job, Produzione futura, Quote di creazione distribuite, Retention e cancellazione automatica (+4 more)

### Community 78 - "scan-api.ts"

Cohesion: 0.11
Nodes (9): HttpDescription, readBodyLimited(), ScanApiApplication, ScanApiHandlerOptions, packages_scanner_core_dist_application_http_v1_d_mapcreatescanrequestv1, packages_scanner_core_dist_application_http_v1_d_mapscanapplicationerrorv1, packages_scanner_core_dist_application_http_v1_d_mapscanpayloadtoolargev1, packages_scanner_core_dist_application_http_v1_d_presentcreatescanresultv1 (+1 more)

### Community 79 - "daemon.ts"

Cohesion: 0.17
Nodes (13): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), abortableSleep(), WorkerLogger, env (+5 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.17
Nodes (18): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_HINT_ELEMENTS, CONSENT_TOKENS (+10 more)

### Community 82 - "report-presenter.tsx"

Cohesion: 0.14
Nodes (18): AuditRow(), formatDate(), outcomeEdge, ReportView(), download(), downloadPdf(), ReportViewProps, cardMeta() (+10 more)

### Community 83 - "consent-evidence.ts"

Cohesion: 0.10
Nodes (18): CONSENT_COLLECTION_LIMITS, ConsentAction, consentActionElementSchema, consentActionSchema, ConsentCandidateSource, consentCandidateSourceSchema, consentCollectionEvidenceSchema, consentContainerElementSchema (+10 more)

### Community 84 - "e2e-smoke.test.ts"

Cohesion: 0.14
Nodes (14): SCAN_CLIENT_COOKIE_NAME, ScanApiRequest, cleanup(), hasTestDatabase, nodeBodyToWeb(), pipeWebBody(), startHttpServer(), TerminalResource (+6 more)

### Community 85 - "business-evaluation.ts"

Cohesion: 0.19
Nodes (18): Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability(), indexEvidenceIds() (+10 more)

### Community 86 - "compose.ts"

Cohesion: 0.14
Nodes (15): env, createScanReadinessCheck(), withTimeout(), createRealScanApiEntry(), createScanApiGate(), createSharedScanApiComposition(), globalState(), ScanApiGateDeps (+7 more)

### Community 87 - "scan-flow.test.tsx"

Cohesion: 0.11
Nodes (21): HomePage(), onSubmit(), isAbortError(), readScan(), submitScan(), SubmitScanInput, SubmitScanResult, input (+13 more)

### Community 88 - "robots.ts"

Cohesion: 0.09
Nodes (29): RFC-3986, CappedRobotsRequest, compilePattern(), decodePercentOctetsForRobots(), PATH_ALPHABET, PATTERN_ALPHABET, PatternCase, patternCases() (+21 more)

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.15
Nodes (12): evaluatedJob(), markets, matrix, queuedJob(), context, CONSENT_CORPUS_ORIGIN, CONSENT_CORPUS_TIME, CONSENT_PRIVATE_MARKERS (+4 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.22
Nodes (17): completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability(), evaluateContactSendConfiguration() (+9 more)

### Community 91 - "crawler-etiquette.test.ts"

Cohesion: 0.13
Nodes (11): Scansione one-shot controllata, Scansione one-shot controllata, job, robotsOpts, StreamingRoute, DEFAULT_SCAN_LIMITS, DnsResolver, narrowScanLimits() (+3 more)

### Community 92 - "src/consent.ts"

Cohesion: 0.12
Nodes (25): JURISDICTION_REGISTRY_VERSION, technicalCatalog, CONSENT_CATALOG_VERSION, CONSENT_SOURCE_REVIEW_DATE, consentRuleMetadata, consentSources(), index, input() (+17 more)

### Community 93 - "Runbook operativo"

Cohesion: 0.12
Nodes (15): 10. Backup e ripristino PostgreSQL (responsabilità infrastrutturale), 11. Rotazione dei segreti, 12. Incidente SSRF/egress, 13. Disabilitazione immediata di API o worker (gate esistenti), 14. Smoke test produttivo controllato, 1. Prima pubblicazione, 2. Applicazione delle migrazioni, 3. Avvio di web e worker (+7 more)

### Community 94 - "policy.ts"

Cohesion: 0.20
Nodes (12): candidateForLink(), CandidateLabel, DocumentCandidateMatch, link(), isConsentSettingsControl(), CANDIDATE_PRIORITY, candidateFor(), COMPANY_INDICATORS (+4 more)

### Community 95 - "memory.ts"

Cohesion: 0.19
Nodes (18): createMemoryScanRepository(), finalize(), mutate(), originOwned(), owned(), OriginLeaseRecord, parseOriginLeaseOptions(), requireOriginHash() (+10 more)

### Community 96 - "src/contact-form.ts"

Cohesion: 0.21
Nodes (14): businessDefinition(), consentDefinition(), CONTACT_FORM_SOURCE_REVIEW_DATE, contactFormRuleMetadata, contactFormSendConfigurationRuleMetadata, contactFormSources(), documentaryDefinition(), evaluateContactFormCatalog() (+6 more)

### Community 97 - "app/page.tsx"

Cohesion: 0.10
Nodes (23): config, apps_web_src_app_globals, cabinetGrotesk, metadata, satoshi, CONTROLS, Flow, PHASE_ORDER (+15 more)

### Community 98 - "renderReportPdf"

Cohesion: 0.32
Nodes (19): renderReportPdf(), applicabilityReason(), applicabilityStatus(), block(), blockHeight(), countsGrid(), cover(), drawBlock() (+11 more)

### Community 99 - "html/collector.test.ts"

Cohesion: 0.14
Nodes (13): Evidenze statiche per Cookie Policy e consenso, createStaticHtmlCollector(), harness(), job, collectOfflinePages(), emptyPageData(), makeHtmlEvidence(), navigationExclusion() (+5 more)

### Community 101 - "src/engine.ts"

Cohesion: 0.26
Nodes (15): Flusso futuro e stato attuale, Smoke test end-to-end locale, Applicabilità, tempo e verifiche manuali, groupCountries(), jurisdictionWarnings(), resolveApplicability(), evaluateBusinessCatalog(), defineCatalog() (+7 more)

### Community 102 - "Contratto HTTP scansioni v1"

Cohesion: 0.25
Nodes (7): Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Errori pubblici, Identità anonima del client, Lettura futura: GET /api/v1/scans/{scanId}, Passo successivo, message()

### Community 103 - "packages_shared_dist_index"

Cohesion: 0.13
Nodes (19): databaseEnv, originOptions, sandbox, sandbox, loadMigrations(), migrate(), prepareMigrations(), createPostgresPool() (+11 more)

### Community 106 - "contracts.ts"

Cohesion: 0.10
Nodes (22): createOriginPacer(), OriginPacer, OriginPacerOptions, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS, TlsMetadata, harness() (+14 more)

### Community 107 - "market-selector.tsx"

Cohesion: 0.35
Nodes (5): SUPPORTED_COUNTRIES, filterMarketCountries(), MarketSelector(), MarketSelectorProps, toggleMarketCode()

### Community 108 - "ScanRepository"

Cohesion: 0.13
Nodes (5): Lease, ownership e crash, ScanRepository, report(), Harness, repositoryContract()

### Community 109 - "baseline-interactions.js"

Cohesion: 0.13
Nodes (19): clear, countryInput, esc(), form, marketButton, notices, phaseKeys, phases (+11 more)

### Community 110 - "ref_node_crypto"

Cohesion: 0.18
Nodes (19): RepositoryUnavailableError, createPostgresScanRepository(), finalize(), mutate(), owned(), read(), mapPostgresRepositoryError(), transientCodes (+11 more)

### Community 111 - "src/engine.test.ts"

Cohesion: 0.13
Nodes (18): JURISDICTION_GROUPS, SUPPORTED_COUNTRIES, RuleDefinition, check(), definition(), evidence(), input(), job (+10 more)

### Community 112 - "observability.ts"

Cohesion: 0.14
Nodes (14): attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields, phaseSchema (+6 more)

### Community 113 - "ready/route.ts"

Cohesion: 0.29
Nodes (5): GET(), check, GET(), healthResponse(), ScanReadinessDependencies

### Community 114 - "src/evaluate.ts"

Cohesion: 0.10
Nodes (27): evaluateCollectedEvidence(), historicalCatalog, evaluatedJob, ScanExecutorOptions, collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), createOneShotExecutor(), packages_scanner_core_dist_application_index_d_scanexecutionerror (+19 more)

### Community 115 - "contact-form/index.ts"

Cohesion: 0.11
Nodes (18): Flusso additivo dei moduli di contatto, buildContactFormEvidenceIndex(), classificationCategory, collectedPages(), Draft, draftOf(), FormDetail, packages_shared_dist_index_contact_form_index_priority (+10 more)

### Community 116 - "index.tsx"

Cohesion: 0.06
Nodes (23): Confini e dipendenze, Accessibilità e confini, Direzione grafica dell'interfaccia, Perché uno stile globale e non un CSS Module, Responsive, Tipografia, Token, Alert() (+15 more)

### Community 117 - "business/business.test.ts"

Cohesion: 0.13
Nodes (16): home(), notice(), parse(), scenario(), evaluatedJob(), matrix, queuedJob(), BUSINESS_CORPUS_ORIGIN (+8 more)

### Community 118 - "transport/engine.ts"

Cohesion: 0.14
Nodes (15): ConnectionMetadata, SecureHttpDocument, SecureTransportError, assertRemoteAddress(), checkAborted(), normalizedIp(), withDeadline(), documentType() (+7 more)

### Community 119 - "polling.ts"

Cohesion: 0.36
Nodes (8): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast, WatchOutcome, watchScan()

### Community 138 - "Extractable reusable UI patterns"

Cohesion: 0.14
Nodes (13): Alert, AuditDisclosure, Button, ExpandableDetail, Extractable reusable UI patterns, Field, FilterPills, KpiBlock (+5 more)

### Community 140 - "report-pdf-handler.ts"

Cohesion: 0.15
Nodes (10): handlers, download, GET(), runtime, handlers, createReportPdfHandler(), createScanApiHandlers(), realHandlers() (+2 more)

### Community 141 - "site-compliance-scanner — fresh exploration"

Cohesion: 0.20
Nodes (9): Explicit branch-specific override: Neo-Brutalist, Mode A — Dossier aperto, Mode B — Osservatorio, Mode BASELINE — reproduction ONLY, Mode selection, Product and content, Scope and hard constraints, Shared accessibility and responsive rules (+1 more)

### Community 143 - "Existing functional states and display data"

Cohesion: 0.29
Nodes (6): Existing functional states and display data, Home/form, Lifecycle and recovery copy, Prototype boundary, Same fixture for all three drafts, Terminal report structure and semantics

### Community 144 - "Shared UI component ground truth"

Cohesion: 0.29
Nodes (6): `apps/web/src/lib/scan-ui/countries.ts`, `apps/web/src/lib/scan-ui/market-selector.tsx`, Form pattern, `packages/ui/src/index.tsx`, Primitive export index, Shared UI component ground truth

### Community 145 - "Shared layouts"

Cohesion: 0.29
Nodes (6): `apps/web/src/app/layout.tsx`, `apps/web/src/app/preview/preview-report-client.tsx`, Development-only preview wrapper, PillHeader and BrandGlyph, Production page composition, Shared layouts

### Community 146 - "Theme ground truth"

Cohesion: 0.29
Nodes (6): `apps/web/postcss.config.mjs`, `apps/web/src/app/globals.css`, `apps/web/src/app/layout.tsx`, Part 1 — compact tokens, Part 2 — complete raw project theme sources, Theme ground truth

### Community 147 - "save-neo-pending.mjs"

Cohesion: 0.22
Nodes (7): contextFiles, directory, file, pending, root, state, temp

### Community 148 - "Complete local dependency trees"

Cohesion: 0.33
Nodes (5): Complete local dependency trees, Generation context selection, /preview — development-only report fixture, / — production homepage, declaration form, scan lifecycle, report, Shared route layout

### Community 149 - "Routes and rendered branches"

Cohesion: 0.33
Nodes (5): Accessibility and responsive, Homepage and form, Lifecycle and error states, Report requirements, Routes and rendered branches

### Community 150 - "save-resume.mjs"

Cohesion: 0.22
Nodes (8): contextFiles, dir, fingerprints, result, root, session, targetPath, tempPath

### Community 153 - "evidence-index.ts"

Cohesion: 0.20
Nodes (12): packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, evaluateConsentScanEvidence(), buildSiteEvidenceIndex(), isPage(), safeUrl() (+4 more)

### Community 154 - "report-pdf.test.ts"

Cohesion: 0.18
Nodes (7): job, owner, request(), resource, token, ScanApiGate, ref_node_zlib

### Community 159 - "report-pdf.ts"

Cohesion: 0.15
Nodes (12): FONT_CODE_POINT_RANGES, APPLICABILITY_REASON_LABELS, APPLICABILITY_STATUS_LABELS, ATTENTION, COUNT_LABELS, DATE_FORMAT, DATE_TIME_FORMAT, MANUAL (+4 more)

### Community 160 - "ticker-band.tsx"

Cohesion: 0.35
Nodes (11): advanceTickerOffset(), reducedMotionServerSnapshot(), reducedMotionSnapshot(), subscribeReducedMotion(), Ticker(), TICKER_MIN_ITEMS, TICKER_SPEED_PX_PER_SECOND, tickerActionLabel() (+3 more)

### Community 161 - "contact-form-corpus.test.ts"

Cohesion: 0.23
Nodes (11): dataOf(), observed(), anonymousChoice, CONTACT_FORM_CORPUS_ORIGIN, CONTACT_FORM_CORPUS_TIME, CONTACT_FORM_PRIVATE_MARKERS, contactFormCorpus, ContactFormScenario (+3 more)

### Community 162 - "production-surface.test.ts"

Cohesion: 0.17
Nodes (10): fontsDir, globals, layout, page, presenter, scanPage, summary, ui (+2 more)

### Community 163 - "Architettura"

Cohesion: 0.17
Nodes (12): Application layer asincrono, Architettura, Catalogo 1.2.0 e baseline di consenso statica, Catalogo 1.3.0 e baseline aziendale statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Integrazione documentale 1.1.0 (+4 more)

### Community 164 - "ref_node_path"

Cohesion: 0.29
Nodes (5): terminal, track(), ref_node_os, ref_node_path, @playwright/test

### Community 165 - "devDependencies"

Cohesion: 0.20
Nodes (10): devDependencies, jsdom, @playwright/test, postcss, tailwindcss, @tailwindcss/postcss, @types/pdfkit, @types/react (+2 more)

### Community 166 - "dependencies"

Cohesion: 0.22
Nodes (9): dependencies, next, pdfkit, react, react-dom, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared (+1 more)

### Community 167 - "parser.test.ts"

Cohesion: 0.22
Nodes (5): context, packages_shared_dist_index_consent_collection_limits, packages_shared_dist_index_consentevidencedata, packages_shared_dist_index_consentevidenceschema, packages_shared_dist_index_html_collection_limits

### Community 168 - "scripts"

Cohesion: 0.25
Nodes (8): scripts, build, dev, start, test, test:browser, test:smoke, typecheck

### Community 169 - "ticker-band.test.tsx"

Cohesion: 0.25
Nodes (3): frames, REDUCED_MOTION_QUERY, react-dom

### Community 170 - "evidence-index.test.ts"

Cohesion: 0.57
Nodes (7): collected(), home(), link(), page(), record(), transport(), packages_shared_dist_index_htmlevidencedata

## Knowledge Gaps

- **1013 isolated node(s):** `form`, `statusArea`, `reportArea`, `urlInput`, `countryInput` (+1008 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1329 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **38 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Why does `pg` connect `postgres.ts` to `database/package.json`, `packages_shared_dist_index`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Are the 12 inferred relationships involving `stableCompare()` (e.g. with `sorted()` and `sorted()`) actually correct?**
  _`stableCompare()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `form`, `statusArea`, `reportArea` to the rest of the system?**
  _1013 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `worker/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12648221343873517 - nodes in this community are weakly interconnected._
- **Should `preflight.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13054187192118227 - nodes in this community are weakly interconnected._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
