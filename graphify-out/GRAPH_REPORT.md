# Graph Report - progetto (2026-09-21)

## Corpus Check

- 258 files · ~173,481 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 4, .example 3, .css 1)

## Summary

- 2290 nodes · 4819 edges · 124 communities (108 shown, 16 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 130 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `2abaa68d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- worker/src/index.ts
- ref_vitest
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
- document-corpus.test.ts
- compilerOptions
- tasks
- src/engine.ts
- contact-form/contact-form.test.ts
- ui/package.json
- rules/package.json
- integration/retention.test.ts
- zod
- document-evaluation.ts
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
- modern.tsx
- scanner-core/tsconfig.json
- shared/tsconfig.json
- 001_scan_jobs.sql
- apps_web_next_dev_types_root_params_d
- graphify reference: add a URL and watch a folder
- graphify reference: commit hook and native CLAUDE.md integration
- graphify reference: incremental update and cluster-only
- evaluateScanEvidence
- graphify reference: GitHub clone and cross-repo merge
- graphify reference: transcribe video and audio
- extraction-spec.md
- one-shot.ts
- html/business.ts
- src/business.ts
- layout.tsx
- runtime-boundary.test.ts
- html.ts
- Sicurezza dello scanner HTTP
- preview-fixture.ts
- summary.test.ts
- contracts.ts
- Modello di conformità
- evidence-index.test.ts
- business/index.ts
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
- evidence-index.ts
- robots.ts
- consent/consent.test.ts
- contact-form-evaluation.ts
- crawler-etiquette.test.ts
- evaluateCatalog
- contact-form/index.ts
- policy.ts
- postgres.ts
- src/contact-form.ts
- client.ts
- ScanApiApplication
- html/collector.ts
- Architettura
- html/collector.test.ts
- Contratto HTTP scansioni v1
- packages_shared_dist_index
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- native.ts
- loop.test.ts
- ScanRepository
- contact-form-corpus.test.ts
- createPostgresScanRepository
- src/engine.test.ts
- observability.ts
- ready/route.ts
- src/evaluate.ts
- one-shot-entry.ts
- index.tsx
- app/page.tsx
- web/AGENTS.md
- packages_ui_dist_index_badge
- packages_ui_dist_index_card
- packages_ui_dist_index_section
- packages_ui_dist_index_steps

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
- `Selezione documentale multipagina` --references--> `observed()` [INFERRED]
  docs/compliance-model.md → packages/scanner-core/src/html/contact-form-corpus.test.ts
- `Valutazione offline, senza AI` --references--> `evaluateScanEvidence()` [INFERRED]
  README.md → packages/scanner-core/src/index.ts
- `Applicabilità, tempo e verifiche manuali` --references--> `TargetMarket` [INFERRED]
  docs/compliance-model.md → packages/shared/src/domain.ts

## Import Cycles

- None detected.

## Communities (124 total, 16 thin omitted)

### Community 0 - "worker/src/index.ts"

Cohesion: 0.13
Nodes (15): createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions, WorkerHealthServerResult (+7 more)

### Community 1 - "ref_vitest"

Cohesion: 0.16
Nodes (12): databaseEnv, env, parseScanRetentionConfig(), runScanRetention(), ScanRetentionConfig, ScanRetentionOutcome, base, value() (+4 more)

### Community 2 - "parseHtmlDocument"

Cohesion: 0.23
Nodes (15): parseEvidence(), parseEvidence(), parse(), parse(), page(), adjacent(), ancestor(), consentHintElement() (+7 more)

### Community 3 - "run-once.ts"

Cohesion: 0.30
Nodes (10): evaluateCollectedEvidence(), runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture(), packages_database_dist_index, packages_database_dist_index_creatememoryscanrepository, packages_scanner_core_dist_application_index_d (+2 more)

### Community 4 - "web/package.json"

Cohesion: 0.05
Nodes (38): dependencies, next, react, react-dom, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, @site-compliance/ui (+30 more)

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

Cohesion: 0.12
Nodes (14): handlers, correlationIdFor(), createScanApiHandlers(), MAX_SCAN_API_BODY_BYTES, SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS, differentBody, makeApplication(), makeHandlers() (+6 more)

### Community 14 - "document-corpus.test.ts"

Cohesion: 0.14
Nodes (14): Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Corpus offline documentale, Pubblicazioni e replay, category(), applicableEu, collectedPrivacy, CORPUS_ORIGIN, CORPUS_TIME (+6 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "src/engine.ts"

Cohesion: 0.13
Nodes (21): Applicabilità, tempo e verifiche manuali, groupCountries(), JURISDICTION_REGISTRY_VERSION, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, ruleCatalog, key() (+13 more)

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

Cohesion: 0.11
Nodes (24): build(), sandbox, base, completeOld(), failOld(), hoursAgo(), repository, sandbox (+16 more)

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

Cohesion: 0.15
Nodes (14): Flusso futuro e stato attuale, Smoke test end-to-end locale, packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule, assembleScanReport() (+6 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.11
Nodes (23): countryCodeSchema, base, database, databaseSsl, databaseUrl, oneShot, parseDatabaseEnv(), parseEnv() (+15 more)

### Community 27 - "catalog.ts"

Cohesion: 0.25
Nodes (13): decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls, Facts, forCompleted(), Hop (+5 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (10): Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner, Trasporto HTTP e collector (+2 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.07
Nodes (39): packages_database_dist_index_repositoryunavailableerror, packages_database_dist_index_scanclaim, executor, request, setup(), mapCreateScanRequestV1(), mapScanApplicationErrorV1(), mapScanDependencyUnavailableV1() (+31 more)

### Community 30 - "transport/index.ts"

Cohesion: 0.12
Nodes (10): createOriginPacer(), OriginPacer, OriginPacerOptions, createSecureHttpTransport(), packages_scanner_core_src_transport_index_securehttpurl, nativeIo, MemorySocket, mocks (+2 more)

### Community 31 - "parser.ts"

Cohesion: 0.08
Nodes (40): ancestorIn(), attr(), BusinessCategory, BusinessCounter, CHECKBOX_ROLES, collectConsent(), ConsentActionElement, ConsentCollection (+32 more)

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

### Community 41 - "report-view.ts"

Cohesion: 0.09
Nodes (33): EditorialReport(), LIMITATION_ENTRIES, LIMITATION_SOURCE, LocalizedLimitation, localizeLimitations(), NOT_OBSERVED_STATIC_NOTE, NOT_OBSERVED_STATIC_RULES, RULE_PRESENTATION (+25 more)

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

### Community 48 - "modern.tsx"

Cohesion: 0.09
Nodes (33): DesignLabClient(), STAGE_LABELS, Viewport, VIEWPORT_LABELS, EditorialHome(), EditorialScanning(), toneText, edge (+25 more)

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

### Community 56 - "evaluateScanEvidence"

Cohesion: 0.20
Nodes (10): MVP deterministico senza AI, job(), failure(), outcome(), run(), check(), collect(), report() (+2 more)

### Community 63 - "one-shot.ts"

Cohesion: 0.08
Nodes (38): assertOneShotGuards(), createAllowlistRestrictedTransport(), createOneShotExecutor(), dryRunOneShot(), end(), loadOneShotAllowlist(), normalizeOneShotHostname(), ONE_SHOT_CATALOG_VERSION (+30 more)

### Community 64 - "html/business.ts"

Cohesion: 0.09
Nodes (37): sorted(), sorted(), BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation (+29 more)

### Community 65 - "src/business.ts"

Cohesion: 0.16
Nodes (26): businessRuleMetadata, businessSources(), consentDefinition(), RuleDefinition, completePage(), Consent, ConsentCoverage, containerActions() (+18 more)

### Community 66 - "layout.tsx"

Cohesion: 0.33
Nodes (4): apps_web_src_app_globals, inter, metadata, packages_shared_dist_index_product_name

### Community 67 - "runtime-boundary.test.ts"

Cohesion: 0.22
Nodes (8): BUSINESS_CATALOG_VERSION, CONSENT_CATALOG_VERSION, DOCUMENT_CATALOG_VERSION, ENGINE_VERSION, packages_rules_src_index_engine_version, packages_rules_src_index_jurisdiction_registry_version, root, runtimeFiles

### Community 68 - "html.ts"

Cohesion: 0.09
Nodes (24): count, DocumentCandidate, documentCandidateSchema, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData (+16 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.14
Nodes (14): Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine implementato, Confine PostgreSQL, Coordinamento distribuito per origine, DNS, pinning e TLS, Health check, readiness e osservabilità, Job applicativi ed errori pubblici (+6 more)

### Community 70 - "preview-fixture.ts"

Cohesion: 0.12
Nodes (17): config, DESIGN_DIRECTIONS, DesignDirectionKey, designLabEnabled(), DesignLabPage(), PreviewPage(), PreviewReportClient(), buildPreviewResource() (+9 more)

### Community 71 - "summary.test.ts"

Cohesion: 0.13
Nodes (17): CONFIDENCE_LABELS, FindingView, OUTCOME_LABELS, RISK_LABELS, RuleRowView, SCAN_PHASE_LABELS, SCAN_STATUS_LABELS, ScanSummaryView (+9 more)

### Community 72 - "contracts.ts"

Cohesion: 0.12
Nodes (20): collectorWithTransport(), createTransportEvidenceCollector(), evidenceData(), limitations, ConnectionMetadata, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS (+12 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.29
Nodes (7): Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Modello di conformità, Selezione documentale multipagina, Versionamento e riproducibilità, ComplianceRule

### Community 74 - "evidence-index.test.ts"

Cohesion: 0.47
Nodes (8): execute(), collected(), home(), link(), page(), record(), transport(), input()

### Community 75 - "business/index.ts"

Cohesion: 0.08
Nodes (31): Catalogo 1.3.0 e baseline aziendale statica, home(), notice(), parse(), scenario(), evaluatedJob(), matrix, queuedJob() (+23 more)

### Community 76 - "html/index.ts"

Cohesion: 0.09
Nodes (33): ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES, CONTACT_FORM_VOCABULARY, ContactCheckboxObservation, contactCheckboxPurpose(), contactFieldCategory() (+25 more)

### Community 77 - "Persistenza PostgreSQL dei job"

Cohesion: 0.17
Nodes (12): Quote distribuite sulla creazione, clientScopeHash(), Driver e configurazione, Idempotenza e acquisizione, Persistenza PostgreSQL dei job, Produzione futura, Quote di creazione distribuite, Retention e cancellazione automatica (+4 more)

### Community 78 - "scan-api.ts"

Cohesion: 0.08
Nodes (11): handlers, HttpDescription, ScanApiGate, ScanApiHandlerOptions, packages_scanner_core_dist_application_http_v1_d, packages_scanner_core_dist_application_http_v1_d_mapcreatescanrequestv1, packages_scanner_core_dist_application_http_v1_d_mapscanapplicationerrorv1, packages_scanner_core_dist_application_http_v1_d_mapscandependencyunavailablev1 (+3 more)

### Community 79 - "daemon.ts"

Cohesion: 0.16
Nodes (16): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), abortableSleep(), backoff(), OwnershipLostError (+8 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.17
Nodes (19): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_HINT_ELEMENTS, CONSENT_TOKENS (+11 more)

### Community 82 - "report-presenter.tsx"

Cohesion: 0.12
Nodes (19): cardMeta(), formatDate(), outcomeTone, overallState, ReportView(), download(), ReportViewProps, OVERALL_LEVEL_LABELS (+11 more)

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

Cohesion: 0.14
Nodes (16): env, createScanReadinessCheck(), withTimeout(), createRealScanApiEntry(), createScanApiGate(), createSharedScanApiComposition(), globalState(), scanQuotaConfigFromEnv() (+8 more)

### Community 87 - "evidence-index.ts"

Cohesion: 0.22
Nodes (10): packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, buildSiteEvidenceIndex(), isPage(), safeUrl(), tier() (+2 more)

### Community 88 - "robots.ts"

Cohesion: 0.09
Nodes (29): RFC-3986, CappedRobotsRequest, compilePattern(), decodePercentOctetsForRobots(), PATH_ALPHABET, PATTERN_ALPHABET, PatternCase, patternCases() (+21 more)

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.12
Nodes (16): packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, evaluatedJob(), markets, matrix, queuedJob(), evaluateConsentScanEvidence(), context (+8 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.20
Nodes (18): completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability(), evaluateContactSendConfiguration() (+10 more)

### Community 91 - "crawler-etiquette.test.ts"

Cohesion: 0.12
Nodes (12): Scansione one-shot controllata, Scansione one-shot controllata, job, robotsOpts, StreamingRoute, DEFAULT_SCAN_LIMITS, DnsResolver, narrowScanLimits() (+4 more)

### Community 92 - "evaluateCatalog"

Cohesion: 0.14
Nodes (24): BUSINESS_SOURCE_REVIEW_DATE, evaluateBusinessCatalog(), businessIndex, index, input(), job(), defineCatalog(), CONSENT_SOURCE_REVIEW_DATE (+16 more)

### Community 93 - "contact-form/index.ts"

Cohesion: 0.12
Nodes (17): Flusso additivo dei moduli di contatto, buildContactFormEvidenceIndex(), classificationCategory, collectedPages(), Draft, draftOf(), FormDetail, packages_shared_dist_index_contact_form_index_priority (+9 more)

### Community 94 - "policy.ts"

Cohesion: 0.22
Nodes (12): candidateForLink(), CandidateLabel, DocumentCandidateMatch, link(), CANDIDATE_PRIORITY, candidateFor(), COMPANY_INDICATORS, DOCUMENT_INDICATORS (+4 more)

### Community 95 - "postgres.ts"

Cohesion: 0.13
Nodes (30): CreateJobResult, JobMutationResult, ScanClaim, createMemoryScanRepository(), finalize(), mutate(), originOwned(), owned() (+22 more)

### Community 96 - "src/contact-form.ts"

Cohesion: 0.22
Nodes (13): technicalCatalog, CONTACT_FORM_CATALOG_VERSION, CONTACT_FORM_SOURCE_REVIEW_DATE, contactFormRuleMetadata, contactFormSendConfigurationRuleMetadata, contactFormSources(), businessIndex, contactIndex (+5 more)

### Community 97 - "client.ts"

Cohesion: 0.21
Nodes (13): isAbortError(), submitScan(), SubmitScanInput, SubmitScanResult, input, jsonResponse(), problemResponse(), queuedResource (+5 more)

### Community 98 - "ScanApiApplication"

Cohesion: 0.20
Nodes (5): ScanApiGateDeps, ScanApiPoolEntry, readBodyLimited(), ScanApiApplication, Pool PostgreSQL condiviso del web

### Community 99 - "html/collector.ts"

Cohesion: 0.14
Nodes (20): Evidenze statiche per Cookie Policy e consenso, createStaticHtmlCollector(), HtmlCollectorDependencies, limitations, harness(), collectOfflinePages(), DiscoveredPage, emptyPageData() (+12 more)

### Community 100 - "Architettura"

Cohesion: 0.17
Nodes (12): summarizeScanResource(), Application layer asincrono, Architettura, Catalogo 1.2.0 e baseline di consenso statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Integrazione documentale 1.1.0 (+4 more)

### Community 101 - "html/collector.test.ts"

Cohesion: 0.13
Nodes (8): job, TlsMetadata, harness(), response(), tls, NetworkIo, PinnedConnection, WireResponse

### Community 102 - "Contratto HTTP scansioni v1"

Cohesion: 0.25
Nodes (7): Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Errori pubblici, Identità anonima del client, Lettura futura: GET /api/v1/scans/{scanId}, Passo successivo, message()

### Community 103 - "packages_shared_dist_index"

Cohesion: 0.13
Nodes (19): originOptions, sandbox, sandbox, loadMigrations(), migrate(), Migration, prepareMigrations(), createPostgresPool() (+11 more)

### Community 106 - "native.ts"

Cohesion: 0.25
Nodes (13): SecureTransportError, assertRemoteAddress(), checkAborted(), normalizedIp(), withDeadline(), connect(), noDataAsEmpty(), resolve() (+5 more)

### Community 107 - "loop.test.ts"

Cohesion: 0.21
Nodes (8): execute(), Harness, makeLogger(), makeSleep(), reportFor(), startLoop(), packages_database_dist_index_originkeysha256, packages_shared_dist_index_observabilityentry

### Community 108 - "ScanRepository"

Cohesion: 0.13
Nodes (5): Lease, ownership e crash, ScanRepository, report(), Harness, repositoryContract()

### Community 109 - "contact-form-corpus.test.ts"

Cohesion: 0.23
Nodes (11): dataOf(), observed(), anonymousChoice, CONTACT_FORM_CORPUS_ORIGIN, CONTACT_FORM_CORPUS_TIME, CONTACT_FORM_PRIVATE_MARKERS, contactFormCorpus, ContactFormScenario (+3 more)

### Community 110 - "createPostgresScanRepository"

Cohesion: 0.23
Nodes (15): RepositoryUnavailableError, createPostgresScanRepository(), finalize(), mutate(), owned(), read(), mapPostgresRepositoryError(), transientCodes (+7 more)

### Community 111 - "src/engine.test.ts"

Cohesion: 0.21
Nodes (11): JURISDICTION_GROUPS, check(), definition(), evidence(), input(), job, rule(), packages_rules_src_index_definecatalog (+3 more)

### Community 112 - "observability.ts"

Cohesion: 0.14
Nodes (14): attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields, phaseSchema (+6 more)

### Community 113 - "ready/route.ts"

Cohesion: 0.29
Nodes (5): GET(), check, GET(), healthResponse(), ScanReadinessDependencies

### Community 114 - "src/evaluate.ts"

Cohesion: 0.10
Nodes (26): historicalCatalog, evaluatedJob, ScanExecutorOptions, evaluateLocalFixture(), collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), packages_scanner_core_dist_application_index_d_scanexecutionerror, packages_scanner_core_dist_application_index_d_scanexecutor (+18 more)

### Community 115 - "one-shot-entry.ts"

Cohesion: 0.33
Nodes (5): env, logger, packages_database_dist_postgres_d_createpostgrespool, packages_database_dist_postgres_d_createpostgresscanrepository, packages_shared_dist_index_parseoneshotenv

### Community 116 - "index.tsx"

Cohesion: 0.05
Nodes (22): Confini e dipendenze, AlertProps, alertVariants, auditBar, auditText, AuditTone, BadgeProps, badgeVariants (+14 more)

### Community 119 - "app/page.tsx"

Cohesion: 0.10
Nodes (26): Flow, HomePage(), onSubmit(), startWatching(), HOW_IT_WORKS, PHASE_ORDER, phaseIndexOf(), WHAT_WE_CHECK (+18 more)

## Knowledge Gaps

- **842 isolated node(s):** `config`, `name`, `version`, `private`, `type` (+837 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1126 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Why does `next` connect `preview-fixture.ts` to `layout.tsx`, `web/package.json`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Are the 12 inferred relationships involving `stableCompare()` (e.g. with `sorted()` and `sorted()`) actually correct?**
  _`stableCompare()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `config`, `name`, `version` to the rest of the system?**
  _842 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `worker/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.05128205128205128 - nodes in this community are weakly interconnected._
- **Should `site-compliance-scanner` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
