# Graph Report - progetto (2026-09-21)

## Corpus Check

- 239 files · ~158,513 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 4, .example 3, .css 1)

## Summary

- 2109 nodes · 4432 edges · 120 communities (108 shown, 12 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 130 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `3761776e`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- worker/src/index.ts
- retention.ts
- parseHtmlDocument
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
- scan-api.test.ts
- evaluateScanEvidence
- compilerOptions
- tasks
- src/engine.test.ts
- contact-form/contact-form.test.ts
- ui/package.json
- rules/package.json
- catalog.ts
- zod
- document-evaluation.ts
- compilerOptions
- scanner-core/src/index.ts
- shared/src/env.ts
- packages_shared_dist_index_observedevidence
- site-compliance-scanner
- http-v1.ts
- src/evaluate.ts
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
- integration/retention.test.ts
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
- apps_web_next_dev_types_root_params_d
- graphify reference: add a URL and watch a folder
- graphify reference: commit hook and native CLAUDE.md integration
- graphify reference: incremental update and cluster-only
- Architettura
- graphify reference: GitHub clone and cross-repo merge
- graphify reference: transcribe video and audio
- extraction-spec.md
- one-shot.ts
- html/business.ts
- src/consent.ts
- layout.tsx
- packages_shared_dist_index
- html.ts
- Sicurezza dello scanner HTTP
- Contratto HTTP scansioni v1
- page.tsx
- contracts.ts
- Modello di conformità
- evidence-index.test.ts
- business/business.test.ts
- html/index.ts
- Persistenza PostgreSQL dei job
- scan-api.ts
- daemon.ts
- html/consent.ts
- html/collector.ts
- consent-evidence.ts
- e2e-smoke.test.ts
- business-evaluation.ts
- compose.ts
- evidence-index.ts
- robots.ts
- consent/consent.test.ts
- contact-form-evaluation.ts
- client.ts
- crawler-etiquette.test.ts
- application/index.ts
- policy.ts
- postgres.ts
- src/contact-form.ts
- polling.ts
- ScanApiApplication
- parser.test.ts
- executor.ts
- html/collector.test.ts
- dependencies
- ref_vitest
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- transport/index.ts
- devDependencies
- ScanRepository
- business/index.ts
- createPostgresScanRepository
- scripts
- observability.ts
- ready/route.ts
- loop.test.ts
- HTML statico: quarto incremento
- Confini e dipendenze
- contact-form/index.ts
- scans/route.ts
- HomePage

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

- `Coordinamento distribuito per origine` --references--> `originKeySha256()` [INFERRED]
  AGENTS.md → packages/database/src/quotas.ts
- `Coordinamento distribuito per origine` --references--> `originKeySha256()` [INFERRED]
  docs/security.md → packages/database/src/quotas.ts
- `Catalogo 1.3.0 e baseline aziendale statica` --references--> `buildBusinessEvidenceIndex()` [INFERRED]
  docs/architecture.md → packages/scanner-core/src/business/index.ts
- `Flusso additivo dei moduli di contatto` --references--> `buildContactFormEvidenceIndex()` [INFERRED]
  docs/architecture.md → packages/scanner-core/src/contact-form/index.ts
- `Valutazione offline, senza AI` --references--> `evaluateScanEvidence()` [INFERRED]
  README.md → packages/scanner-core/src/index.ts

## Import Cycles

- None detected.

## Communities (120 total, 12 thin omitted)

### Community 0 - "worker/src/index.ts"

Cohesion: 0.13
Nodes (15): createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions, WorkerHealthServerResult (+7 more)

### Community 1 - "retention.ts"

Cohesion: 0.39
Nodes (6): parseScanRetentionConfig(), runScanRetention(), ScanRetentionConfig, ScanRetentionOutcome, base, value()

### Community 2 - "parseHtmlDocument"

Cohesion: 0.19
Nodes (19): parseEvidence(), parseEvidence(), parse(), parse(), page(), safeUrl(), adjacent(), ancestor() (+11 more)

### Community 3 - "run-once.ts"

Cohesion: 0.32
Nodes (9): runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture(), packages_database_dist_index, packages_database_dist_index_creatememoryscanrepository, packages_scanner_core_dist_application_index_d, packages_scanner_core_dist_application_index_d_applicationresult (+1 more)

### Community 4 - "web/package.json"

Cohesion: 0.12
Nodes (16): react, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, @types/react, vitest, name, private (+8 more)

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

Cohesion: 0.07
Nodes (29): dependencies, pg, @site-compliance/shared, devDependencies, @types/pg, exports, ./migrations, ./postgres (+21 more)

### Community 10 - "What You Must Do When Invoked"

Cohesion: 0.08
Nodes (24): For /graphify add and --watch, For /graphify query, For the commit hook and native CLAUDE.md integration, For --update and --cluster-only, /graphify, Honesty Rules, Interpreter guard for subcommands, Part A - Structural extraction for code files (+16 more)

### Community 11 - "contact-form-evidence.ts"

Cohesion: 0.04
Nodes (47): CONTACT_FORM_COLLECTION_LIMITS, CONTACT_FORM_INDEX_PRIORITY, ContactActionRelation, contactActionRelationSchema, ContactAntiAutomationSignal, contactAntiAutomationSignalSchema, ContactAriaAssociation, contactAriaAssociationSchema (+39 more)

### Community 12 - "worker/package.json"

Cohesion: 0.09
Nodes (21): dependencies, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, devDependencies, tsx, @site-compliance/database, @site-compliance/scanner-core (+13 more)

### Community 13 - "scan-api.test.ts"

Cohesion: 0.14
Nodes (13): correlationIdFor(), createScanApiHandlers(), MAX_SCAN_API_BODY_BYTES, SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS, differentBody, makeApplication(), makeHandlers(), postgresPoolMock (+5 more)

### Community 14 - "evaluateScanEvidence"

Cohesion: 0.09
Nodes (26): MVP deterministico senza AI, Integrazione documentale 1.1.0, Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Corpus offline documentale, Pubblicazioni e replay, job(), failure(), outcome() (+18 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "src/engine.test.ts"

Cohesion: 0.13
Nodes (20): Applicabilità, tempo e verifiche manuali, groupCountries(), JURISDICTION_GROUPS, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, check(), definition() (+12 more)

### Community 18 - "contact-form/contact-form.test.ts"

Cohesion: 0.11
Nodes (30): Evidenze HTML statiche 1.0.0, Selezione documentale multipagina, accesso(), ambiguousComplete(), combined(), contatti(), evaluate(), evaluatedJob() (+22 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.08
Nodes (25): import, types, import, types, import, types, dependencies, @site-compliance/shared (+17 more)

### Community 21 - "catalog.ts"

Cohesion: 0.24
Nodes (14): RuleDefinition, RuleEvaluator, decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls, Facts (+6 more)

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

Cohesion: 0.16
Nodes (12): packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule, assembleScanReport(), createScanJob(), request (+4 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.11
Nodes (23): countryCodeSchema, base, database, databaseSsl, databaseUrl, oneShot, parseDatabaseEnv(), parseEnv() (+15 more)

### Community 27 - "packages_shared_dist_index_observedevidence"

Cohesion: 0.15
Nodes (15): Flusso futuro e stato attuale, Smoke test end-to-end locale, ruleCatalog, key(), undetermined(), evaluateRule(), EvaluationContext, packages_rules_src_index_rulecatalog (+7 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (10): Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner, Trasporto HTTP e collector (+2 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.14
Nodes (22): mapCreateScanRequestV1(), mapScanApplicationErrorV1(), mapScanDependencyUnavailableV1(), mapScanPayloadTooLargeV1(), Operation, presentCreateScanResultV1(), presentReadScanResultV1(), presentScanV1() (+14 more)

### Community 30 - "src/evaluate.ts"

Cohesion: 0.13
Nodes (19): historicalCatalog, evaluatedJob, evaluateLocalFixture(), collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), packages_scanner_core_dist_application_index_d_scanexecutionerror, packages_scanner_core_dist_business_index_d, packages_scanner_core_dist_business_index_d_evaluatebusinessscanevidence (+11 more)

### Community 31 - "parser.ts"

Cohesion: 0.11
Nodes (33): ancestorIn(), attr(), BusinessCategory, BusinessCounter, CHECKBOX_ROLES, collectConsent(), ConsentActionElement, ConsentCollection (+25 more)

### Community 32 - "scan-api-v1.ts"

Cohesion: 0.06
Nodes (42): common, CreateScanBodyV1, createScanBodyV1Schema, CreateScanHeadersV1, createScanHeadersV1Schema, CreateScanResponseV1, createScanResponseV1Schema, problemResponse (+34 more)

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

### Community 41 - "integration/retention.test.ts"

Cohesion: 0.11
Nodes (26): originOptions, sandbox, build(), sandbox, base, completeOld(), failOld(), hoursAgo() (+18 more)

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

### Community 53 - "graphify reference: add a URL and watch a folder"

Cohesion: 0.50
Nodes (3): For /graphify add, For --watch, graphify reference: add a URL and watch a folder

### Community 54 - "graphify reference: commit hook and native CLAUDE.md integration"

Cohesion: 0.50
Nodes (3): For git commit hook, For native CLAUDE.md integration, graphify reference: commit hook and native CLAUDE.md integration

### Community 55 - "graphify reference: incremental update and cluster-only"

Cohesion: 0.50
Nodes (3): For --cluster-only, For --update (incremental re-extraction), graphify reference: incremental update and cluster-only

### Community 56 - "Architettura"

Cohesion: 0.17
Nodes (12): Application layer asincrono, Architettura, Catalogo 1.2.0 e baseline di consenso statica, Catalogo 1.3.0 e baseline aziendale statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Flusso additivo dei moduli di contatto (+4 more)

### Community 63 - "one-shot.ts"

Cohesion: 0.08
Nodes (41): assertOneShotGuards(), createAllowlistRestrictedTransport(), dryRunOneShot(), end(), env, logger, loadOneShotAllowlist(), normalizeOneShotHostname() (+33 more)

### Community 64 - "html/business.ts"

Cohesion: 0.10
Nodes (33): BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation, businessIdentifierSignals(), BusinessLabel (+25 more)

### Community 65 - "src/consent.ts"

Cohesion: 0.17
Nodes (20): consentDefinition(), consentRuleMetadata, consentSources(), completePage(), Consent, ConsentCoverage, containerActions(), coverage() (+12 more)

### Community 66 - "layout.tsx"

Cohesion: 0.25
Nodes (5): config, apps_web_src_app_globals, metadata, packages_shared_dist_index_product_name, next

### Community 67 - "packages_shared_dist_index"

Cohesion: 0.11
Nodes (31): JURISDICTION_REGISTRY_VERSION, BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, businessRuleMetadata, businessSources(), businessIndex, index, input() (+23 more)

### Community 68 - "html.ts"

Cohesion: 0.09
Nodes (24): count, DocumentCandidate, documentCandidateSchema, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData (+16 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.14
Nodes (14): Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine implementato, Confine PostgreSQL, Coordinamento distribuito per origine, DNS, pinning e TLS, Health check, readiness e osservabilità, Job applicativi ed errori pubblici (+6 more)

### Community 70 - "Contratto HTTP scansioni v1"

Cohesion: 0.25
Nodes (7): Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Errori pubblici, Identità anonima del client, Lettura futura: GET /api/v1/scans/{scanId}, Passo successivo, message()

### Community 71 - "page.tsx"

Cohesion: 0.11
Nodes (22): Flow, CONFIDENCE_LABELS, FindingView, isTerminalScan(), OUTCOME_LABELS, RISK_LABELS, RuleRowView, SCAN_PHASE_LABELS (+14 more)

### Community 72 - "contracts.ts"

Cohesion: 0.11
Nodes (25): EvidenceCollector, collectorWithTransport(), createTransportEvidenceCollector(), limitations, ConnectionMetadata, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS (+17 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.40
Nodes (5): Catalogo tecnico 1.0.0, Copertura e limiti, Modello di conformità, Versionamento e riproducibilità, ComplianceRule

### Community 74 - "evidence-index.test.ts"

Cohesion: 0.57
Nodes (7): collected(), home(), link(), page(), record(), transport(), packages_shared_dist_index_htmlevidencedata

### Community 75 - "business/business.test.ts"

Cohesion: 0.16
Nodes (13): home(), notice(), parse(), scenario(), evaluatedJob(), matrix, queuedJob(), BUSINESS_CORPUS_ORIGIN (+5 more)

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

### Community 82 - "html/collector.ts"

Cohesion: 0.11
Nodes (21): createStaticHtmlCollector(), HtmlCollectorDependencies, limitations, harness(), DiscoveredPage, HtmlPageContext, makeHtmlEvidence(), ParsedHtmlPage (+13 more)

### Community 83 - "consent-evidence.ts"

Cohesion: 0.10
Nodes (18): CONSENT_COLLECTION_LIMITS, ConsentAction, consentActionElementSchema, consentActionSchema, ConsentCandidateSource, consentCandidateSourceSchema, consentCollectionEvidenceSchema, consentContainerElementSchema (+10 more)

### Community 84 - "e2e-smoke.test.ts"

Cohesion: 0.13
Nodes (15): SCAN_CLIENT_COOKIE_NAME, ScanApiRequest, cleanup(), hasTestDatabase, nodeBodyToWeb(), pipeWebBody(), startHttpServer(), TerminalResource (+7 more)

### Community 85 - "business-evaluation.ts"

Cohesion: 0.15
Nodes (22): Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability(), indexEvidenceIds() (+14 more)

### Community 86 - "compose.ts"

Cohesion: 0.15
Nodes (14): env, createScanReadinessCheck(), withTimeout(), createRealScanApiEntry(), createScanApiGate(), createSharedScanApiComposition(), globalState(), SharedScanApiDependencies (+6 more)

### Community 87 - "evidence-index.ts"

Cohesion: 0.16
Nodes (15): packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, evaluateConsentScanEvidence(), buildSiteEvidenceIndex() (+7 more)

### Community 88 - "robots.ts"

Cohesion: 0.09
Nodes (29): RFC-3986, CappedRobotsRequest, compilePattern(), decodePercentOctetsForRobots(), PATH_ALPHABET, PATTERN_ALPHABET, PatternCase, patternCases() (+21 more)

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.15
Nodes (12): evaluatedJob(), markets, matrix, queuedJob(), context, CONSENT_CORPUS_ORIGIN, CONSENT_CORPUS_TIME, CONSENT_PRIVATE_MARKERS (+4 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.20
Nodes (18): completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability(), evaluateContactSendConfiguration() (+10 more)

### Community 91 - "client.ts"

Cohesion: 0.17
Nodes (14): isAbortError(), SubmitScanInput, SubmitScanResult, input, jsonResponse(), problemResponse(), queuedResource, SUPPORTED_COUNTRIES (+6 more)

### Community 92 - "crawler-etiquette.test.ts"

Cohesion: 0.18
Nodes (4): job, robotsOpts, StreamingRoute, ROBOTS_LIMITS

### Community 93 - "application/index.ts"

Cohesion: 0.14
Nodes (15): packages_database_dist_index_repositoryunavailableerror, packages_database_dist_index_scanclaim, executor, request, setup(), ApplicationResult, createScanApplication(), sanitizeScanFailure() (+7 more)

### Community 94 - "policy.ts"

Cohesion: 0.23
Nodes (12): Evidenze statiche per Cookie Policy e consenso, candidateForLink(), CandidateLabel, link(), CANDIDATE_PRIORITY, candidateFor(), DOCUMENT_INDICATORS, navigationExclusion() (+4 more)

### Community 95 - "postgres.ts"

Cohesion: 0.11
Nodes (34): CreateJobResult, JobMutationResult, ScanClaim, createMemoryScanRepository(), finalize(), mutate(), originOwned(), owned() (+26 more)

### Community 96 - "src/contact-form.ts"

Cohesion: 0.23
Nodes (18): evaluateBusinessCatalog(), defineCatalog(), evaluateConsentCatalog(), CONTACT_FORM_CATALOG_VERSION, CONTACT_FORM_SOURCE_REVIEW_DATE, contactFormRuleMetadata, contactFormSendConfigurationRuleMetadata, contactFormSources() (+10 more)

### Community 97 - "polling.ts"

Cohesion: 0.36
Nodes (8): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast, WatchOutcome, watchScan()

### Community 98 - "ScanApiApplication"

Cohesion: 0.20
Nodes (5): ScanApiGateDeps, ScanApiPoolEntry, readBodyLimited(), ScanApiApplication, Pool PostgreSQL condiviso del web

### Community 99 - "parser.test.ts"

Cohesion: 0.22
Nodes (5): context, packages_shared_dist_index_consent_collection_limits, packages_shared_dist_index_consentevidencedata, packages_shared_dist_index_consentevidenceschema, packages_shared_dist_index_html_collection_limits

### Community 100 - "executor.ts"

Cohesion: 0.29
Nodes (6): ScanExecutorOptions, packages_scanner_core_dist_application_index_d_scanexecutor, packages_scanner_core_dist_html_index_d_createstatichtmlcollector, packages_scanner_core_dist_transport_index_d_createoriginpacer, packages_scanner_core_dist_transport_index_d_createsecurehttptransport, packages_shared_dist_index_default_scan_user_agent

### Community 101 - "html/collector.test.ts"

Cohesion: 0.13
Nodes (12): execute(), job, DEFAULT_SCAN_LIMITS, DnsResolver, validateDestination(), validateRedirect(), harness(), input() (+4 more)

### Community 102 - "dependencies"

Cohesion: 0.25
Nodes (8): dependencies, next, react, react-dom, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, @site-compliance/ui

### Community 103 - "ref_vitest"

Cohesion: 0.12
Nodes (19): databaseEnv, sandbox, loadMigrations(), migrate(), Migration, prepareMigrations(), createPostgresPool(), row() (+11 more)

### Community 106 - "transport/index.ts"

Cohesion: 0.11
Nodes (18): createOriginPacer(), OriginPacer, OriginPacerOptions, TlsMetadata, connect(), nativeIo, noDataAsEmpty(), resolve() (+10 more)

### Community 107 - "devDependencies"

Cohesion: 0.29
Nodes (7): devDependencies, postcss, tailwindcss, @tailwindcss/postcss, @types/react, @types/react-dom, vitest

### Community 108 - "ScanRepository"

Cohesion: 0.13
Nodes (5): Lease, ownership e crash, ScanRepository, report(), Harness, repositoryContract()

### Community 109 - "business/index.ts"

Cohesion: 0.17
Nodes (14): evaluateBusinessScanEvidence(), buildBusinessEvidenceIndex(), categoryOf(), collectedPages(), Draft, draftOf(), outcomeOf(), packages_shared_dist_index_business_index_priority (+6 more)

### Community 110 - "createPostgresScanRepository"

Cohesion: 0.23
Nodes (15): RepositoryUnavailableError, createPostgresScanRepository(), finalize(), mutate(), owned(), read(), mapPostgresRepositoryError(), transientCodes (+7 more)

### Community 111 - "scripts"

Cohesion: 0.29
Nodes (7): scripts, build, dev, start, test, test:smoke, typecheck

### Community 112 - "observability.ts"

Cohesion: 0.14
Nodes (14): attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields, phaseSchema (+6 more)

### Community 113 - "ready/route.ts"

Cohesion: 0.29
Nodes (5): GET(), check, GET(), healthResponse(), ScanReadinessDependencies

### Community 114 - "loop.test.ts"

Cohesion: 0.19
Nodes (10): evaluateCollectedEvidence(), execute(), Harness, makeLogger(), makeSleep(), reportFor(), startLoop(), createOneShotExecutor() (+2 more)

### Community 115 - "HTML statico: quarto incremento"

Cohesion: 0.33
Nodes (6): Scansione one-shot controllata, scanQuotaConfigFromEnv(), HTML statico: quarto incremento, Parser scelto e limiti, Scansione one-shot controllata, narrowScanLimits()

### Community 116 - "Confini e dipendenze"

Cohesion: 0.50
Nodes (4): Confini e dipendenze, Button(), Field(), ref_react

### Community 117 - "contact-form/index.ts"

Cohesion: 0.11
Nodes (21): sorted(), evaluateContactFormScanEvidence(), buildContactFormEvidenceIndex(), classificationCategory, collectedPages(), Draft, draftOf(), FormDetail (+13 more)

### Community 119 - "HomePage"

Cohesion: 0.60
Nodes (6): HomePage(), onSubmit(), startWatching(), readScan(), submitScan(), summarizeScanResource()

## Knowledge Gaps

- **788 isolated node(s):** `config`, `name`, `version`, `private`, `type` (+783 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1029 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `typescript` connect `package.json` to `packages_shared_dist_index`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Why does `pg` connect `ref_vitest` to `database/package.json`, `retention.ts`, `postgres.ts`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Are the 12 inferred relationships involving `stableCompare()` (e.g. with `sorted()` and `sorted()`) actually correct?**
  _`stableCompare()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `config`, `name`, `version` to the rest of the system?**
  _788 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `worker/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
