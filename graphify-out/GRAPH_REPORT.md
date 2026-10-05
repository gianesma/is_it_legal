# Graph Report - progetto (2026-10-05)

## Corpus Check

- 303 files · ~205,907 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 17 file(s) not represented in the graph (top: (none) 5, .woff2 4, .example 3)

## Summary

- 2594 nodes · 5283 edges · 159 communities (123 shown, 36 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 159 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `a79029c0`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- worker/src/index.ts
- retention.ts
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
- integration/retention.test.ts
- document-corpus.test.ts
- compilerOptions
- tasks
- scan-api.test.ts
- contact-form/contact-form.test.ts
- ui/package.json
- rules/package.json
- database/src/index.ts
- zod
- src/consent.ts
- compilerOptions
- scanner-core/src/index.ts
- shared/src/env.ts
- catalog.ts
- site-compliance-scanner
- http-v1.ts
- transport/index.ts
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
- evaluateScanEvidence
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
- consent-evaluation.ts
- Layout & Structure
- loop.test.ts
- html.ts
- Sicurezza dello scanner HTTP
- report-pdf.test.ts
- summary.test.ts
- Deployment — audit pre-deployment provider-neutral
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
- app/page.tsx
- robots.ts
- consent/consent.test.ts
- contact-form-evaluation.ts
- crawler-etiquette.test.ts
- runtime-boundary.test.ts
- Runbook operativo
- policy.ts
- postgres.ts
- src/contact-form.ts
- scan-page-client.tsx
- renderReportPdf
- html/collector.test.ts
- report.pdf/route.ts
- web/src/env.ts
- packages_shared_dist_index
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- transport/engine.test.ts
- ScanRepository
- baseline-interactions.js
- createPostgresScanRepository
- packages_shared_dist_index_observedevidence
- observability.ts
- ready/route.ts
- src/evaluate.ts
- index.tsx
- business/index.ts
- contracts.ts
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
- ScanApiApplication
- scans/route.ts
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
- fonts/README.md
- apps_web_src_app_neo_preview_preview_module
- packages_ui_dist_index_phasechips
- packages_ui_dist_index_progresstrack
- report-pdf.ts
- ticker-band.tsx
- Architettura
- scan-flow.test.tsx
- evidence-index.test.ts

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
- `Selezione documentale multipagina` --references--> `observed()` [INFERRED]
  docs/compliance-model.md → packages/scanner-core/src/html/contact-form-corpus.test.ts

## Import Cycles

- None detected.

## Communities (159 total, 36 thin omitted)

### Community 0 - "worker/src/index.ts"

Cohesion: 0.13
Nodes (15): createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions, WorkerHealthServerResult (+7 more)

### Community 1 - "retention.ts"

Cohesion: 0.43
Nodes (5): parseScanRetentionConfig(), runScanRetention(), ScanRetentionConfig, ScanRetentionOutcome, base

### Community 2 - "preflight.ts"

Cohesion: 0.13
Nodes (23): Migration, area(), checkMigrationExpectations(), checkPublications(), examplesMode, rootDir, envString(), EXAMPLE_FILES (+15 more)

### Community 3 - "run-once.ts"

Cohesion: 0.36
Nodes (8): runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture(), packages_database_dist_index, packages_database_dist_index_creatememoryscanrepository, packages_scanner_core_dist_application_index_d, packages_scanner_core_dist_application_index_d_createscanapplication

### Community 4 - "web/package.json"

Cohesion: 0.04
Nodes (45): dependencies, next, pdfkit, react, react-dom, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared (+37 more)

### Community 5 - "site-compliance-scanner"

Cohesion: 0.13
Nodes (15): Application layer e job, Buona condotta del crawler, Collector HTML statico, Comandi dalla root, Convenzioni, Coordinamento distribuito per origine, graphify, Health, readiness e osservabilità (+7 more)

### Community 6 - "package.json"

Cohesion: 0.05
Nodes (43): devDependencies, eslint, eslint-config-next, prettier, turbo, @types/node, typescript, typescript-eslint (+35 more)

### Community 7 - "domain.ts"

Cohesion: 0.05
Nodes (43): ApplicabilityDecision, applicabilityDecisionSchema, catalogMetadata, CatalogRule, catalogRuleSchema, complianceRuleSchema, ConfidenceLevel, confidenceLevelSchema (+35 more)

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

### Community 13 - "integration/retention.test.ts"

Cohesion: 0.14
Nodes (18): build(), sandbox, base, completeOld(), failOld(), hoursAgo(), repository, sandbox (+10 more)

### Community 14 - "document-corpus.test.ts"

Cohesion: 0.16
Nodes (12): Corpus offline documentale, category(), applicableEu, collectedPrivacy, CORPUS_ORIGIN, CORPUS_TIME, DocumentaryScenario, documentCorpus (+4 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "scan-api.test.ts"

Cohesion: 0.13
Nodes (14): correlationIdFor(), createScanApiHandlers(), MAX_SCAN_API_BODY_BYTES, SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS, differentBody, makeApplication(), makeHandlers(), postgresPoolMock (+6 more)

### Community 18 - "contact-form/contact-form.test.ts"

Cohesion: 0.07
Nodes (44): Flusso additivo dei moduli di contatto, accesso(), ambiguousComplete(), combined(), contatti(), evaluate(), evaluatedJob(), getForm() (+36 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.08
Nodes (25): import, types, import, types, import, types, dependencies, @site-compliance/shared (+17 more)

### Community 21 - "database/src/index.ts"

Cohesion: 0.21
Nodes (12): CreateJobResult, ScanClaim, acquired(), job(), packages_shared_dist_index_managedscanjob, packages_shared_dist_index_managedscanjobschema, packages_shared_dist_index_parsedatabaseenv, packages_shared_dist_index_publicscanerror (+4 more)

### Community 22 - "zod"

Cohesion: 0.11
Nodes (18): dependencies, ipaddr.js, zod, exports, ./scan-api-v1, files, name, private (+10 more)

### Community 23 - "src/consent.ts"

Cohesion: 0.23
Nodes (17): documentaryDefinition(), consentRuleMetadata, consentSources(), documentaryDefinition(), documentaryDefinition(), completePage(), coverage(), decision() (+9 more)

### Community 24 - "compilerOptions"

Cohesion: 0.14
Nodes (13): compilerOptions, incremental, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 25 - "scanner-core/src/index.ts"

Cohesion: 0.09
Nodes (23): Flusso futuro e stato attuale, HTML statico: quarto incremento, Parser scelto e limiti, Smoke test end-to-end locale, packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog (+15 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.11
Nodes (24): 1.1 Web — Next.js (App Router), countryCodeSchema, base, database, databaseSsl, databaseUrl, oneShot, parseDatabaseEnv() (+16 more)

### Community 27 - "catalog.ts"

Cohesion: 0.25
Nodes (13): decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls, Facts, forCompleted(), Hop (+5 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (10): Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner, Trasporto HTTP e collector (+2 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.07
Nodes (41): Errori pubblici, packages_database_dist_index_repositoryunavailableerror, packages_database_dist_index_scanclaim, executor, request, setup(), mapCreateScanRequestV1(), mapScanApplicationErrorV1() (+33 more)

### Community 30 - "transport/index.ts"

Cohesion: 0.12
Nodes (10): createOriginPacer(), OriginPacer, OriginPacerOptions, TransportOptions, createSecureHttpTransport(), nativeIo, MemorySocket, mocks (+2 more)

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
Nodes (36): JURISDICTION_LABELS, LIMITATION_ENTRIES, LIMITATION_SOURCE, LocalizedLimitation, localizeLimitations(), NOT_OBSERVED_STATIC_NOTE, NOT_OBSERVED_STATIC_RULES, RULE_PRESENTATION (+28 more)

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

### Community 48 - "evaluateScanEvidence"

Cohesion: 0.17
Nodes (13): MVP deterministico senza AI, Integrazione documentale 1.1.0, Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Pubblicazioni e replay, job(), failure(), run(), check() (+5 more)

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

Cohesion: 0.07
Nodes (24): fontsDir, globals, layout, page, presenter, scanPage, summary, ui (+16 more)

### Community 63 - "one-shot.ts"

Cohesion: 0.08
Nodes (41): assertOneShotGuards(), createAllowlistRestrictedTransport(), dryRunOneShot(), end(), env, logger, loadOneShotAllowlist(), normalizeOneShotHostname() (+33 more)

### Community 64 - "html/business.ts"

Cohesion: 0.08
Nodes (40): sorted(), sorted(), BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation (+32 more)

### Community 65 - "consent-evaluation.ts"

Cohesion: 0.22
Nodes (15): consentDefinition(), completePage(), Consent, ConsentCoverage, containerActions(), coverage(), decision(), evaluateConsentInterfaceReview() (+7 more)

### Community 66 - "Layout & Structure"

Cohesion: 0.08
Nodes (23): Authentic content mapping — the ONLY deviations from original spec, Authority and scope, Browser Mockup Dashboard, Feature Grid, Final CTA & Footer, Hero Section, How It Works, Layout & Structure (+15 more)

### Community 67 - "loop.test.ts"

Cohesion: 0.19
Nodes (10): evaluateCollectedEvidence(), execute(), Harness, makeLogger(), makeSleep(), reportFor(), startLoop(), createOneShotExecutor() (+2 more)

### Community 68 - "html.ts"

Cohesion: 0.09
Nodes (24): count, DocumentCandidate, documentCandidateSchema, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData (+16 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.14
Nodes (14): Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine implementato, Confine PostgreSQL, Coordinamento distribuito per origine, DNS, pinning e TLS, Health check, readiness e osservabilità, Job applicativi ed errori pubblici (+6 more)

### Community 70 - "report-pdf.test.ts"

Cohesion: 0.08
Nodes (23): terminal, PreviewPage(), PreviewReportClient(), report(), createReportPdfHandler(), job, owner, request() (+15 more)

### Community 71 - "summary.test.ts"

Cohesion: 0.12
Nodes (20): jurisdictionLabel(), CONFIDENCE_LABELS, FindingView, OUTCOME_LABELS, RISK_LABELS, RuleRowView, SCAN_PHASE_LABELS, SCAN_STATUS_LABELS (+12 more)

### Community 72 - "Deployment — audit pre-deployment provider-neutral"

Cohesion: 0.13
Nodes (14): 1.2 Worker — processo Node persistente, 1.3 PostgreSQL, 1.4 Comandi di manutenzione, 1.5 Strumenti locali (mai in produzione), 1. Topologia risultante, 2. Ordine corretto di migrazione e avvio, 3. Porte e probe, 4. Deploy, restart, crash e rollback (+6 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.20
Nodes (10): Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Fatti, valutazioni e correzioni, Modello di conformità, Selezione documentale multipagina, Versionamento e riproducibilità, ComplianceRule (+2 more)

### Community 74 - "html/collector.ts"

Cohesion: 0.13
Nodes (16): HtmlCollectorDependencies, limitations, DiscoveredPage, HtmlPageContext, ParsedHtmlPage, FetchRobotsDependencies, RobotsPolicy, ScanLimits (+8 more)

### Community 75 - "parseHtmlDocument"

Cohesion: 0.21
Nodes (20): Evidenze statiche per Cookie Policy e consenso, parseEvidence(), parseEvidence(), parse(), createStaticHtmlCollector(), parse(), page(), adjacent() (+12 more)

### Community 76 - "html/index.ts"

Cohesion: 0.10
Nodes (31): DocumentCandidateMatch, ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES, CONTACT_FORM_VOCABULARY, ContactCheckboxObservation, contactCheckboxPurpose() (+23 more)

### Community 77 - "Persistenza PostgreSQL dei job"

Cohesion: 0.17
Nodes (12): Quote distribuite sulla creazione, clientScopeHash(), Driver e configurazione, Idempotenza e acquisizione, Persistenza PostgreSQL dei job, Produzione futura, Quote di creazione distribuite, Retention e cancellazione automatica (+4 more)

### Community 78 - "scan-api.ts"

Cohesion: 0.10
Nodes (10): HttpDescription, ScanApiGate, ScanApiHandlerOptions, packages_scanner_core_dist_application_http_v1_d, packages_scanner_core_dist_application_http_v1_d_mapcreatescanrequestv1, packages_scanner_core_dist_application_http_v1_d_mapscanapplicationerrorv1, packages_scanner_core_dist_application_http_v1_d_mapscandependencyunavailablev1, packages_scanner_core_dist_application_http_v1_d_mapscanpayloadtoolargev1 (+2 more)

### Community 79 - "daemon.ts"

Cohesion: 0.16
Nodes (16): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), abortableSleep(), backoff(), OwnershipLostError (+8 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.17
Nodes (19): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_HINT_ELEMENTS, CONSENT_TOKENS (+11 more)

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

Cohesion: 0.20
Nodes (18): Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability(), indexEvidenceIds() (+10 more)

### Community 86 - "compose.ts"

Cohesion: 0.16
Nodes (14): createScanReadinessCheck(), withTimeout(), createRealScanApiEntry(), createScanApiGate(), createSharedScanApiComposition(), globalState(), ScanApiGateDeps, scanQuotaConfigFromEnv() (+6 more)

### Community 87 - "app/page.tsx"

Cohesion: 0.10
Nodes (26): CONTROLS, Flow, HomePage(), onSubmit(), PHASE_ORDER, isAbortError(), submitScan(), SubmitScanInput (+18 more)

### Community 88 - "robots.ts"

Cohesion: 0.09
Nodes (27): RFC-3986, compilePattern(), decodePercentOctetsForRobots(), PATH_ALPHABET, PATTERN_ALPHABET, PatternCase, patternCases(), patternStrings() (+19 more)

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.13
Nodes (14): evaluatedJob(), markets, matrix, queuedJob(), context, dataOf(), observed(), CONSENT_CORPUS_ORIGIN (+6 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.20
Nodes (18): JURISDICTION_GROUPS, completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability() (+10 more)

### Community 91 - "crawler-etiquette.test.ts"

Cohesion: 0.14
Nodes (5): job, robotsOpts, StreamingRoute, ROBOTS_LIMITS, NetworkIo

### Community 92 - "runtime-boundary.test.ts"

Cohesion: 0.14
Nodes (14): CONSENT_CATALOG_VERSION, CONSENT_SOURCE_REVIEW_DATE, index, input(), job(), ENGINE_VERSION, packages_rules_src_index_engine_version, packages_rules_src_index_evaluatecatalog (+6 more)

### Community 93 - "Runbook operativo"

Cohesion: 0.12
Nodes (15): 10. Backup e ripristino PostgreSQL (responsabilità infrastrutturale), 11. Rotazione dei segreti, 12. Incidente SSRF/egress, 13. Disabilitazione immediata di API o worker (gate esistenti), 14. Smoke test produttivo controllato, 1. Prima pubblicazione, 2. Applicazione delle migrazioni, 3. Avvio di web e worker (+7 more)

### Community 94 - "policy.ts"

Cohesion: 0.26
Nodes (10): candidateForLink(), CandidateLabel, link(), CANDIDATE_PRIORITY, candidateFor(), DOCUMENT_INDICATORS, normalizeWords(), safeFieldName() (+2 more)

### Community 95 - "postgres.ts"

Cohesion: 0.16
Nodes (23): JobMutationResult, createMemoryScanRepository(), finalize(), mutate(), originOwned(), owned(), OriginLeaseRecord, parseOriginLeaseOptions() (+15 more)

### Community 96 - "src/contact-form.ts"

Cohesion: 0.13
Nodes (35): BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, businessRuleMetadata, businessSources(), evaluateBusinessCatalog(), businessIndex, index, input() (+27 more)

### Community 97 - "scan-page-client.tsx"

Cohesion: 0.10
Nodes (24): config, apps_web_src_app_globals, cabinetGrotesk, metadata, satoshi, readScan(), CorrectionPrompt(), copy() (+16 more)

### Community 98 - "renderReportPdf"

Cohesion: 0.28
Nodes (21): pdfText(), renderReportPdf(), applicabilityReason(), applicabilityStatus(), block(), blockHeight(), countsGrid(), cover() (+13 more)

### Community 99 - "html/collector.test.ts"

Cohesion: 0.16
Nodes (10): Scansione one-shot controllata, Scansione one-shot controllata, job, DEFAULT_SCAN_LIMITS, DnsResolver, narrowScanLimits(), validateDestination(), validateRedirect() (+2 more)

### Community 100 - "report.pdf/route.ts"

Cohesion: 0.67
Nodes (3): download, GET(), runtime

### Community 102 - "web/src/env.ts"

Cohesion: 0.20
Nodes (8): env, importGate(), Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Identità anonima del client, Lettura futura: GET /api/v1/scans/{scanId}, Passo successivo, message()

### Community 103 - "packages_shared_dist_index"

Cohesion: 0.11
Nodes (21): databaseEnv, originOptions, sandbox, sandbox, loadMigrations(), migrate(), prepareMigrations(), createPostgresPool() (+13 more)

### Community 106 - "transport/engine.test.ts"

Cohesion: 0.25
Nodes (7): execute(), CappedRobotsRequest, SecureHttpRequest, harness(), input(), response(), tls

### Community 108 - "ScanRepository"

Cohesion: 0.13
Nodes (5): Lease, ownership e crash, ScanRepository, report(), Harness, repositoryContract()

### Community 109 - "baseline-interactions.js"

Cohesion: 0.13
Nodes (19): clear, countryInput, esc(), form, marketButton, notices, phaseKeys, phases (+11 more)

### Community 110 - "createPostgresScanRepository"

Cohesion: 0.22
Nodes (16): RepositoryUnavailableError, createPostgresScanRepository(), finalize(), mutate(), owned(), read(), mapPostgresRepositoryError(), transientCodes (+8 more)

### Community 111 - "packages_shared_dist_index_observedevidence"

Cohesion: 0.09
Nodes (34): Applicabilità, tempo e verifiche manuali, groupCountries(), JURISDICTION_REGISTRY_VERSION, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, ruleCatalog, RuleDefinition (+26 more)

### Community 112 - "observability.ts"

Cohesion: 0.13
Nodes (15): value(), attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields (+7 more)

### Community 113 - "ready/route.ts"

Cohesion: 0.29
Nodes (5): GET(), check, GET(), healthResponse(), ScanReadinessDependencies

### Community 114 - "src/evaluate.ts"

Cohesion: 0.10
Nodes (25): historicalCatalog, evaluatedJob, ScanExecutorOptions, evaluateLocalFixture(), collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), packages_scanner_core_dist_application_index_d_scanexecutionerror, packages_scanner_core_dist_application_index_d_scanexecutor (+17 more)

### Community 116 - "index.tsx"

Cohesion: 0.06
Nodes (23): Confini e dipendenze, Accessibilità e confini, Direzione grafica dell'interfaccia, Perché uno stile globale e non un CSS Module, Responsive, Tipografia, Token, Alert() (+15 more)

### Community 117 - "business/index.ts"

Cohesion: 0.06
Nodes (45): Catalogo 1.3.0 e baseline aziendale statica, packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, home() (+37 more)

### Community 118 - "contracts.ts"

Cohesion: 0.11
Nodes (29): harness(), ConnectionMetadata, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS, SecureHttpDocument, SecureTransportError, TlsMetadata (+21 more)

### Community 119 - "polling.ts"

Cohesion: 0.31
Nodes (9): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast, WatchOutcome, watchScan() (+1 more)

### Community 138 - "Extractable reusable UI patterns"

Cohesion: 0.14
Nodes (13): Alert, AuditDisclosure, Button, ExpandableDetail, Extractable reusable UI patterns, Field, FilterPills, KpiBlock (+5 more)

### Community 139 - "ScanApiApplication"

Cohesion: 0.29
Nodes (4): ScanApiPoolEntry, readBodyLimited(), ScanApiApplication, Pool PostgreSQL condiviso del web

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

### Community 159 - "report-pdf.ts"

Cohesion: 0.15
Nodes (12): FONT_CODE_POINT_RANGES, APPLICABILITY_REASON_LABELS, APPLICABILITY_STATUS_LABELS, ATTENTION, COUNT_LABELS, DATE_FORMAT, DATE_TIME_FORMAT, MANUAL (+4 more)

### Community 160 - "ticker-band.tsx"

Cohesion: 0.20
Nodes (13): advanceTickerOffset(), reducedMotionServerSnapshot(), reducedMotionSnapshot(), subscribeReducedMotion(), frames, Ticker(), REDUCED_MOTION_QUERY, TICKER_MIN_ITEMS (+5 more)

### Community 163 - "Architettura"

Cohesion: 0.20
Nodes (10): Application layer asincrono, Architettura, Catalogo 1.2.0 e baseline di consenso statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Motore deterministico e decisione: nessuna AI a runtime, Percorso della versione: default 1.3.0 e dispatch del worker (+2 more)

### Community 169 - "scan-flow.test.tsx"

Cohesion: 0.19
Nodes (8): buildCorrectionPrompt(), publicReportDocument(), PRESENTATION_OUTCOME_LABELS, { push, missing }, running, terminal, Pagina scansione, PDF e prompt, react-dom

### Community 170 - "evidence-index.test.ts"

Cohesion: 0.57
Nodes (7): collected(), home(), link(), page(), record(), transport(), packages_shared_dist_index_htmlevidencedata

## Knowledge Gaps

- **1013 isolated node(s):** `form`, `statusArea`, `reportArea`, `urlInput`, `countryInput` (+1008 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1329 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **36 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Why does `typescript` connect `runtime-boundary.test.ts` to `package.json`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Are the 12 inferred relationships involving `stableCompare()` (e.g. with `sorted()` and `sorted()`) actually correct?**
  _`stableCompare()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `form`, `statusArea`, `reportArea` to the rest of the system?**
  _1013 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `worker/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._
- **Should `preflight.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13054187192118227 - nodes in this community are weakly interconnected._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.043478260869565216 - nodes in this community are weakly interconnected._
