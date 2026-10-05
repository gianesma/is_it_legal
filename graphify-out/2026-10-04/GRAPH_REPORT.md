# Graph Report - progetto (2026-10-03)

## Corpus Check

- 295 files · ~196,886 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 15 file(s) not represented in the graph (top: (none) 5, .woff2 4, .example 3)

## Summary

- 2536 nodes · 5135 edges · 159 communities (124 shown, 35 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 154 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `0226dc89`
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
- integration/retention.test.ts
- evidence-index.ts
- compilerOptions
- tasks
- packages_shared_dist_scan_api_v1
- contact-form/contact-form.test.ts
- ui/package.json
- rules/package.json
- ref_vitest
- zod
- document-evaluation.ts
- compilerOptions
- scanner-core/src/index.ts
- shared/src/env.ts
- packages_shared_dist_index_observedevidence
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
- production-surface.test.ts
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
- src/engine.ts
- html.ts
- Sicurezza dello scanner HTTP
- scan-flow.test.tsx
- summary.test.ts
- business/index.ts
- Modello di conformità
- evidence-index.test.ts
- parseHtmlDocument
- html/contact-form.ts
- Persistenza PostgreSQL dei job
- scan-api.test.ts
- loop.test.ts
- html/consent.ts
- report-presenter.tsx
- consent-evidence.ts
- e2e-smoke.test.ts
- business-evaluation.ts
- compose.ts
- client.ts
- html/index.ts
- consent/consent.test.ts
- contact-form-evaluation.ts
- crawler-etiquette.test.ts
- documents.ts
- Runbook operativo
- policy.ts
- memory.ts
- src/contact-form.ts
- app/page.tsx
- Deployment — audit pre-deployment provider-neutral
- html/collector.ts
- Architettura
- html/collector.test.ts
- Contratto HTTP scansioni v1
- packages_shared_dist_index
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- native.ts
- market-selector.tsx
- ScanRepository
- baseline-interactions.js
- createPostgresScanRepository
- src/engine.test.ts
- observability.ts
- health/readiness.ts
- src/evaluate.ts
- contact-form/index.ts
- index.tsx
- business/business.test.ts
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
- contact-form-corpus.test.ts
- parser.test.ts
- site-compliance-scanner — fresh exploration
- robots-differential.test.ts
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
- ref_node_fs
- scan-flow.spec.ts
- fonts/README.md
- apps_web_src_app_neo_preview_preview_module
- packages_ui_dist_index_phasechips
- packages_ui_dist_index_progresstrack

## God Nodes (most connected - your core abstractions)

1. `parseHtmlDocument()` - 61 edges
2. `stableCompare()` - 27 edges
3. `evaluateCatalog()` - 26 edges
4. `SecureHttpUrl` - 24 edges
5. `SecureTransportError` - 23 edges
6. `buildSiteEvidenceIndex()` - 22 edges
7. `sha256()` - 22 edges
8. `createPostgresScanRepository()` - 21 edges
9. `collectConsent()` - 20 edges
10. `evaluateScanEvidence()` - 19 edges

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

## Communities (159 total, 35 thin omitted)

### Community 0 - "worker/src/index.ts"

Cohesion: 0.12
Nodes (16): evaluateLocalFixture(), createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions (+8 more)

### Community 1 - "postgres.ts"

Cohesion: 0.19
Nodes (13): parseOriginLeaseOptions(), checkScanDatabaseReadiness(), parseScanRetentionConfig(), runScanRetention(), ScanRetentionConfig, ScanRetentionOutcome, base, value() (+5 more)

### Community 2 - "preflight.ts"

Cohesion: 0.14
Nodes (21): Migration, area(), checkMigrationExpectations(), checkPublications(), envString(), EXAMPLE_FILES, exampleKnownKeys(), hasKey() (+13 more)

### Community 3 - "run-once.ts"

Cohesion: 0.30
Nodes (8): runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture(), packages_database_dist_index, packages_database_dist_index_creatememoryscanrepository, packages_scanner_core_dist_application_index_d, packages_scanner_core_dist_application_index_d_createscanapplication

### Community 4 - "web/package.json"

Cohesion: 0.04
Nodes (44): dependencies, next, pdfkit, react, react-dom, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared (+36 more)

### Community 5 - "site-compliance-scanner"

Cohesion: 0.12
Nodes (16): Application layer e job, Buona condotta del crawler, Collector HTML statico, Comandi dalla root, Convenzioni, Coordinamento distribuito per origine, graphify, Health, readiness e osservabilità (+8 more)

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

### Community 13 - "integration/retention.test.ts"

Cohesion: 0.15
Nodes (17): build(), sandbox, base, completeOld(), failOld(), hoursAgo(), repository, sandbox (+9 more)

### Community 14 - "evidence-index.ts"

Cohesion: 0.09
Nodes (28): Integrazione documentale 1.1.0, Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Corpus offline documentale, Pubblicazioni e replay, failure(), run(), check(), collect() (+20 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "packages_shared_dist_scan_api_v1"

Cohesion: 0.24
Nodes (11): pdfText(), renderReportPdf(), heading(), text(), CorrectionPrompt(), buildCorrectionPrompt(), publicReportDocument(), Pagina scansione, PDF e prompt (+3 more)

### Community 18 - "contact-form/contact-form.test.ts"

Cohesion: 0.20
Nodes (18): accesso(), ambiguousComplete(), combined(), contatti(), evaluate(), evaluatedJob(), getForm(), home() (+10 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.08
Nodes (25): import, types, import, types, import, types, dependencies, @site-compliance/shared (+17 more)

### Community 21 - "ref_vitest"

Cohesion: 0.14
Nodes (14): originOptions, sandbox, acquired(), job(), driver, report(), time, Harness (+6 more)

### Community 22 - "zod"

Cohesion: 0.11
Nodes (18): dependencies, ipaddr.js, zod, exports, ./scan-api-v1, files, name, private (+10 more)

### Community 23 - "document-evaluation.ts"

Cohesion: 0.33
Nodes (12): documentaryDefinition(), documentaryDefinition(), documentaryDefinition(), completePage(), coverage(), decision(), evaluateFormPrivacy(), evaluatePrivacyDiscovery() (+4 more)

### Community 24 - "compilerOptions"

Cohesion: 0.14
Nodes (13): compilerOptions, incremental, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 25 - "scanner-core/src/index.ts"

Cohesion: 0.11
Nodes (14): packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule, assembleScanReport(), createScanJob(), EvidenceCollector (+6 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.11
Nodes (24): 1.1 Web — Next.js (App Router), countryCodeSchema, base, database, databaseSsl, databaseUrl, oneShot, parseDatabaseEnv() (+16 more)

### Community 27 - "packages_shared_dist_index_observedevidence"

Cohesion: 0.15
Nodes (21): RuleDefinition, EvaluationContext, packages_rules_src_index_rulecatalog, RuleEvaluator, context, evidence, rule, decision() (+13 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (10): Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner, Trasporto HTTP e collector (+2 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.06
Nodes (42): Errori pubblici, packages_database_dist_index_repositoryunavailableerror, packages_database_dist_index_scanclaim, executor, request, setup(), mapCreateScanRequestV1(), mapScanApplicationErrorV1() (+34 more)

### Community 30 - "transport/index.ts"

Cohesion: 0.12
Nodes (10): createOriginPacer(), OriginPacer, OriginPacerOptions, TransportOptions, createSecureHttpTransport(), nativeIo, MemorySocket, mocks (+2 more)

### Community 31 - "parser.ts"

Cohesion: 0.11
Nodes (33): ancestorIn(), attr(), BusinessCategory, BusinessCounter, CHECKBOX_ROLES, collectConsent(), ConsentActionElement, ConsentCollection (+25 more)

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
Nodes (37): copy(), JURISDICTION_LABELS, LIMITATION_ENTRIES, LIMITATION_SOURCE, LocalizedLimitation, localizeLimitations(), NOT_OBSERVED_STATIC_NOTE, NOT_OBSERVED_STATIC_RULES (+29 more)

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

### Community 48 - "production-surface.test.ts"

Cohesion: 0.17
Nodes (10): fontsDir, globals, layout, page, presenter, scanPage, summary, ui (+2 more)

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

Cohesion: 0.08
Nodes (41): assertOneShotGuards(), createAllowlistRestrictedTransport(), createOneShotExecutor(), dryRunOneShot(), env, logger, loadOneShotAllowlist(), normalizeOneShotHostname() (+33 more)

### Community 64 - "html/business.ts"

Cohesion: 0.09
Nodes (35): sorted(), sorted(), BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation (+27 more)

### Community 65 - "src/business.ts"

Cohesion: 0.17
Nodes (23): businessRuleMetadata, businessSources(), consentDefinition(), consentRuleMetadata, consentSources(), completePage(), Consent, ConsentCoverage (+15 more)

### Community 66 - "Layout & Structure"

Cohesion: 0.08
Nodes (23): Authentic content mapping — the ONLY deviations from original spec, Authority and scope, Browser Mockup Dashboard, Feature Grid, Final CTA & Footer, Hero Section, How It Works, Layout & Structure (+15 more)

### Community 67 - "src/engine.ts"

Cohesion: 0.22
Nodes (16): Flusso futuro e stato attuale, Smoke test end-to-end locale, Applicabilità, tempo e verifiche manuali, evaluateBusinessCatalog(), defineCatalog(), ruleCatalog, evaluateConsentCatalog(), evaluateContactFormCatalog() (+8 more)

### Community 68 - "html.ts"

Cohesion: 0.09
Nodes (24): count, DocumentCandidate, documentCandidateSchema, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData (+16 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.14
Nodes (14): Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine implementato, Confine PostgreSQL, Coordinamento distribuito per origine, DNS, pinning e TLS, Health check, readiness e osservabilità, Job applicativi ed errori pubblici (+6 more)

### Community 70 - "scan-flow.test.tsx"

Cohesion: 0.13
Nodes (13): PreviewPage(), PreviewReportClient(), report(), buildPreviewResource(), JURISDICTIONS, LIMITATIONS, Region, Row (+5 more)

### Community 71 - "summary.test.ts"

Cohesion: 0.13
Nodes (19): jurisdictionLabel(), CONFIDENCE_LABELS, FindingView, OUTCOME_LABELS, RISK_LABELS, RuleRowView, SCAN_PHASE_LABELS, SCAN_STATUS_LABELS (+11 more)

### Community 72 - "business/index.ts"

Cohesion: 0.12
Nodes (20): Catalogo 1.3.0 e baseline aziendale statica, packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, evaluateBusinessScanEvidence(), buildBusinessEvidenceIndex(), categoryOf() (+12 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.29
Nodes (7): Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Modello di conformità, Selezione documentale multipagina, Versionamento e riproducibilità, ComplianceRule

### Community 74 - "evidence-index.test.ts"

Cohesion: 0.57
Nodes (7): collected(), home(), link(), page(), record(), transport(), packages_shared_dist_index_htmlevidencedata

### Community 75 - "parseHtmlDocument"

Cohesion: 0.18
Nodes (21): parseEvidence(), parseEvidence(), parse(), parse(), page(), safeUrl(), adjacent(), ancestor() (+13 more)

### Community 76 - "html/contact-form.ts"

Cohesion: 0.09
Nodes (27): ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES, CONTACT_FORM_VOCABULARY, ContactCheckboxObservation, contactCheckboxPurpose(), contactFieldCategory() (+19 more)

### Community 77 - "Persistenza PostgreSQL dei job"

Cohesion: 0.17
Nodes (12): Quote distribuite sulla creazione, clientScopeHash(), Driver e configurazione, Idempotenza e acquisizione, Persistenza PostgreSQL dei job, Produzione futura, Quote di creazione distribuite, Retention e cancellazione automatica (+4 more)

### Community 78 - "scan-api.test.ts"

Cohesion: 0.06
Nodes (32): createReportPdfHandler(), job, owner, request(), resource, token, correlationIdFor(), createScanApiHandlers() (+24 more)

### Community 79 - "loop.test.ts"

Cohesion: 0.09
Nodes (26): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), abortableSleep(), backoff(), OwnershipLostError (+18 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.17
Nodes (18): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_HINT_ELEMENTS, CONSENT_TOKENS (+10 more)

### Community 82 - "report-presenter.tsx"

Cohesion: 0.12
Nodes (20): formatDate(), outcomeEdge, ReportView(), download(), downloadPdf(), ReportViewProps, cardMeta(), FILTER_LABELS (+12 more)

### Community 83 - "consent-evidence.ts"

Cohesion: 0.10
Nodes (18): CONSENT_COLLECTION_LIMITS, ConsentAction, consentActionElementSchema, consentActionSchema, ConsentCandidateSource, consentCandidateSourceSchema, consentCollectionEvidenceSchema, consentContainerElementSchema (+10 more)

### Community 84 - "e2e-smoke.test.ts"

Cohesion: 0.15
Nodes (13): SCAN_CLIENT_COOKIE_NAME, cleanup(), hasTestDatabase, nodeBodyToWeb(), pipeWebBody(), startHttpServer(), TerminalResource, waitForExit() (+5 more)

### Community 85 - "business-evaluation.ts"

Cohesion: 0.16
Nodes (21): Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability(), indexEvidenceIds() (+13 more)

### Community 86 - "compose.ts"

Cohesion: 0.08
Nodes (21): handlers, download, GET(), runtime, handlers, createRealScanApiEntry(), createScanApiGate(), createSharedScanApiComposition() (+13 more)

### Community 87 - "client.ts"

Cohesion: 0.21
Nodes (13): HomePage(), onSubmit(), isAbortError(), submitScan(), SubmitScanInput, SubmitScanResult, input, jsonResponse() (+5 more)

### Community 88 - "html/index.ts"

Cohesion: 0.11
Nodes (28): RFC-3986, packages_scanner_core_src_html_evidence_index_sitedocumentcandidate, packages_scanner_core_src_html_evidence_index_siteevidencecategory, packages_scanner_core_src_html_evidence_index_siteevidenceindex, compilePattern(), decodePercentOctetsForRobots(), encodeNonAsciiOctets(), FetchRobotsDependencies (+20 more)

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.12
Nodes (15): packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, evaluatedJob(), markets, matrix, queuedJob(), evaluateConsentScanEvidence(), context (+7 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.18
Nodes (20): completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability(), evaluateContactSendConfiguration() (+12 more)

### Community 91 - "crawler-etiquette.test.ts"

Cohesion: 0.12
Nodes (13): Scansione one-shot controllata, HTML statico: quarto incremento, Parser scelto e limiti, Scansione one-shot controllata, job, robotsOpts, StreamingRoute, DEFAULT_SCAN_LIMITS (+5 more)

### Community 92 - "documents.ts"

Cohesion: 0.10
Nodes (28): JURISDICTION_REGISTRY_VERSION, BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, businessIndex, index, input(), job(), technicalCatalog (+20 more)

### Community 93 - "Runbook operativo"

Cohesion: 0.12
Nodes (15): 10. Backup e ripristino PostgreSQL (responsabilità infrastrutturale), 11. Rotazione dei segreti, 12. Incidente SSRF/egress, 13. Disabilitazione immediata di API o worker (gate esistenti), 14. Smoke test produttivo controllato, 1. Prima pubblicazione, 2. Applicazione delle migrazioni, 3. Avvio di web e worker (+7 more)

### Community 94 - "policy.ts"

Cohesion: 0.23
Nodes (13): candidateForLink(), CandidateLabel, DocumentCandidateMatch, link(), isConsentSettingsControl(), CANDIDATE_PRIORITY, candidateFor(), COMPANY_INDICATORS (+5 more)

### Community 95 - "memory.ts"

Cohesion: 0.13
Nodes (22): CreateJobResult, JobMutationResult, ScanClaim, createMemoryScanRepository(), finalize(), mutate(), originOwned(), owned() (+14 more)

### Community 96 - "src/contact-form.ts"

Cohesion: 0.23
Nodes (12): CONTACT_FORM_CATALOG_VERSION, CONTACT_FORM_SOURCE_REVIEW_DATE, contactFormRuleMetadata, contactFormSendConfigurationRuleMetadata, contactFormSources(), businessIndex, contactIndex, index (+4 more)

### Community 97 - "app/page.tsx"

Cohesion: 0.08
Nodes (28): config, apps_web_src_app_globals, cabinetGrotesk, metadata, satoshi, CONTROLS, Flow, PHASE_ORDER (+20 more)

### Community 98 - "Deployment — audit pre-deployment provider-neutral"

Cohesion: 0.13
Nodes (14): 1.2 Worker — processo Node persistente, 1.3 PostgreSQL, 1.4 Comandi di manutenzione, 1.5 Strumenti locali (mai in produzione), 1. Topologia risultante, 2. Ordine corretto di migrazione e avvio, 3. Porte e probe, 4. Deploy, restart, crash e rollback (+6 more)

### Community 99 - "html/collector.ts"

Cohesion: 0.14
Nodes (17): createStaticHtmlCollector(), HtmlCollectorDependencies, limitations, collectOfflinePages(), DiscoveredPage, emptyPageData(), makeHtmlEvidence(), ParsedHtmlPage (+9 more)

### Community 100 - "Architettura"

Cohesion: 0.18
Nodes (11): Application layer asincrono, Architettura, Catalogo 1.2.0 e baseline di consenso statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Evidenze statiche per Cookie Policy e consenso, Motore deterministico e decisione: nessuna AI a runtime (+3 more)

### Community 101 - "html/collector.test.ts"

Cohesion: 0.10
Nodes (14): execute(), harness(), job, SecureHttpDocument, withDeadline(), documentType(), fixture(), request (+6 more)

### Community 102 - "Contratto HTTP scansioni v1"

Cohesion: 0.29
Nodes (6): Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Identità anonima del client, Lettura futura: GET /api/v1/scans/{scanId}, Passo successivo, message()

### Community 103 - "packages_shared_dist_index"

Cohesion: 0.21
Nodes (11): sandbox, loadMigrations(), migrate(), prepareMigrations(), createPostgresPool(), env, createPostgresTestSandbox(), createPool() (+3 more)

### Community 106 - "native.ts"

Cohesion: 0.18
Nodes (15): SecureTransportError, TlsMetadata, assertRemoteAddress(), checkAborted(), normalizedIp(), singleHeader(), connect(), noDataAsEmpty() (+7 more)

### Community 107 - "market-selector.tsx"

Cohesion: 0.35
Nodes (5): SUPPORTED_COUNTRIES, filterMarketCountries(), MarketSelector(), MarketSelectorProps, toggleMarketCode()

### Community 109 - "baseline-interactions.js"

Cohesion: 0.13
Nodes (19): clear, countryInput, esc(), form, marketButton, notices, phaseKeys, phases (+11 more)

### Community 110 - "createPostgresScanRepository"

Cohesion: 0.19
Nodes (18): RepositoryUnavailableError, createPostgresScanRepository(), finalize(), mutate(), owned(), read(), mapPostgresRepositoryError(), transientCodes (+10 more)

### Community 111 - "src/engine.test.ts"

Cohesion: 0.14
Nodes (19): groupCountries(), JURISDICTION_GROUPS, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, check(), definition(), evidence() (+11 more)

### Community 112 - "observability.ts"

Cohesion: 0.14
Nodes (14): attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields, phaseSchema (+6 more)

### Community 113 - "health/readiness.ts"

Cohesion: 0.24
Nodes (8): GET(), check, GET(), healthResponse(), createScanReadinessCheck(), ScanReadinessDependencies, withTimeout(), packages_shared_dist_index_parsewebenv

### Community 114 - "src/evaluate.ts"

Cohesion: 0.10
Nodes (25): evaluateCollectedEvidence(), historicalCatalog, evaluatedJob, ScanExecutorOptions, collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), packages_scanner_core_dist_application_index_d_scanexecutionerror, packages_scanner_core_dist_application_index_d_scanexecutor (+17 more)

### Community 115 - "contact-form/index.ts"

Cohesion: 0.12
Nodes (16): Flusso additivo dei moduli di contatto, buildContactFormEvidenceIndex(), classificationCategory, collectedPages(), Draft, draftOf(), FormDetail, packages_shared_dist_index_contact_form_index_priority (+8 more)

### Community 116 - "index.tsx"

Cohesion: 0.06
Nodes (23): Confini e dipendenze, Accessibilità e confini, Direzione grafica dell'interfaccia, Perché uno stile globale e non un CSS Module, Responsive, Tipografia, Token, Alert() (+15 more)

### Community 117 - "business/business.test.ts"

Cohesion: 0.16
Nodes (13): home(), notice(), parse(), scenario(), evaluatedJob(), matrix, queuedJob(), BUSINESS_CORPUS_ORIGIN (+5 more)

### Community 118 - "contracts.ts"

Cohesion: 0.21
Nodes (14): CappedRobotsRequest, collectorWithTransport(), createTransportEvidenceCollector(), limitations, ConnectionMetadata, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS (+6 more)

### Community 119 - "polling.ts"

Cohesion: 0.31
Nodes (9): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast, WatchOutcome, watchScan() (+1 more)

### Community 138 - "Extractable reusable UI patterns"

Cohesion: 0.14
Nodes (13): Alert, AuditDisclosure, Button, ExpandableDetail, Extractable reusable UI patterns, Field, FilterPills, KpiBlock (+5 more)

### Community 139 - "contact-form-corpus.test.ts"

Cohesion: 0.26
Nodes (10): dataOf(), observed(), anonymousChoice, CONTACT_FORM_CORPUS_ORIGIN, CONTACT_FORM_CORPUS_TIME, CONTACT_FORM_PRIVATE_MARKERS, contactFormCorpus, ContactFormScenario (+2 more)

### Community 140 - "parser.test.ts"

Cohesion: 0.20
Nodes (5): context, packages_shared_dist_index_consent_collection_limits, packages_shared_dist_index_consentevidencedata, packages_shared_dist_index_consentevidenceschema, packages_shared_dist_index_html_collection_limits

### Community 141 - "site-compliance-scanner — fresh exploration"

Cohesion: 0.20
Nodes (9): Explicit branch-specific override: Neo-Brutalist, Mode A — Dossier aperto, Mode B — Osservatorio, Mode BASELINE — reproduction ONLY, Mode selection, Product and content, Scope and hard constraints, Shared accessibility and responsive rules (+1 more)

### Community 142 - "robots-differential.test.ts"

Cohesion: 0.20
Nodes (7): PATH_ALPHABET, PATTERN_ALPHABET, PatternCase, patternCases(), patternStrings(), RFC-9309, rule()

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

### Community 153 - "ref_node_fs"

Cohesion: 0.32
Nodes (5): databaseEnv, examplesMode, rootDir, ref_node_fs, ref_node_process

### Community 154 - "scan-flow.spec.ts"

Cohesion: 0.47
Nodes (4): terminal, ref_node_os, ref_node_path, @playwright/test

## Knowledge Gaps

- **1002 isolated node(s):** `form`, `statusArea`, `reportArea`, `urlInput`, `countryInput` (+997 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1310 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **35 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `typescript` connect `documents.ts` to `package.json`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Why does `zod` connect `zod` to `scan-api-v1.ts`, `html.ts`, `domain.ts`, `business-evidence.ts`, `contact-form-evidence.ts`, `observability.ts`, `consent-evidence.ts`, `shared/src/env.ts`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Are the 12 inferred relationships involving `stableCompare()` (e.g. with `sorted()` and `sorted()`) actually correct?**
  _`stableCompare()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `form`, `statusArea`, `reportArea` to the rest of the system?**
  _1002 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `worker/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12121212121212122 - nodes in this community are weakly interconnected._
- **Should `preflight.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.14153846153846153 - nodes in this community are weakly interconnected._
