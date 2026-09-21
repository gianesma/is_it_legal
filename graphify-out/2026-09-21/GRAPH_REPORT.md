# Graph Report - progetto (2026-09-21)

## Corpus Check

- 249 files · ~168,454 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 4, .example 3, .css 1)

## Summary

- 2237 nodes · 4645 edges · 126 communities (108 shown, 18 thin omitted)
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
- src/business.ts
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
- MemorySocket
- scanner-core/tsconfig.json
- shared/tsconfig.json
- 001_scan_jobs.sql
- apps_web_next_dev_types_root_params_d
- graphify reference: add a URL and watch a folder
- graphify reference: commit hook and native CLAUDE.md integration
- graphify reference: incremental update and cluster-only
- packages_shared_dist_index_observedevidence
- graphify reference: GitHub clone and cross-repo merge
- graphify reference: transcribe video and audio
- extraction-spec.md
- one-shot.ts
- html/business.ts
- consent-evaluation.ts
- layout.tsx
- runtime-boundary.test.ts
- html.ts
- Sicurezza dello scanner HTTP
- preview-fixture.ts
- summary.test.ts
- contracts.ts
- Modello di conformità
- evidence-index.test.ts
- business/business.test.ts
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
- packages_shared_dist_index
- robots.ts
- consent/consent.test.ts
- contact-form-evaluation.ts
- crawler-etiquette.test.ts
- evaluateCatalog
- parser.test.ts
- policy.ts
- postgres.ts
- src/contact-form.ts
- polling.ts
- ScanApiApplication
- html/collector.ts
- Architettura
- html/collector.test.ts
- Contratto HTTP scansioni v1
- postgres-transaction.test.ts
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- native.ts
- loop.test.ts
- ScanRepository
- business/index.ts
- createPostgresScanRepository
- clientScopeHash
- observability.ts
- health/readiness.ts
- src/evaluate.ts
- fetchRobotsPolicy
- index.tsx
- [scanId]/route.ts
- Confini e dipendenze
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
- `Catalogo 1.3.0 e baseline aziendale statica` --references--> `buildBusinessEvidenceIndex()` [INFERRED]
  docs/architecture.md → packages/scanner-core/src/business/index.ts
- `Valutazione offline, senza AI` --references--> `evaluateScanEvidence()` [INFERRED]
  README.md → packages/scanner-core/src/index.ts
- `Applicabilità, tempo e verifiche manuali` --references--> `TargetMarket` [INFERRED]
  docs/compliance-model.md → packages/shared/src/domain.ts

## Import Cycles

- None detected.

## Communities (126 total, 18 thin omitted)

### Community 0 - "worker/src/index.ts"

Cohesion: 0.13
Nodes (16): createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions, WorkerHealthServerResult (+8 more)

### Community 1 - "ref_vitest"

Cohesion: 0.13
Nodes (14): databaseEnv, env, parseScanRetentionConfig(), runScanRetention(), ScanRetentionConfig, ScanRetentionOutcome, base, value() (+6 more)

### Community 2 - "parseHtmlDocument"

Cohesion: 0.20
Nodes (18): parseEvidence(), parseEvidence(), parse(), parse(), page(), adjacent(), ancestor(), collectBusiness() (+10 more)

### Community 3 - "run-once.ts"

Cohesion: 0.33
Nodes (9): evaluateCollectedEvidence(), runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture(), packages_database_dist_index, packages_database_dist_index_creatememoryscanrepository, packages_scanner_core_dist_application_index_d (+1 more)

### Community 4 - "web/package.json"

Cohesion: 0.05
Nodes (40): config, dependencies, next, react, react-dom, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared (+32 more)

### Community 5 - "site-compliance-scanner"

Cohesion: 0.12
Nodes (16): Application layer e job, Buona condotta del crawler, Collector HTML statico, Comandi dalla root, Convenzioni, Coordinamento distribuito per origine, graphify, Health, readiness e osservabilità (+8 more)

### Community 6 - "package.json"

Cohesion: 0.05
Nodes (41): devDependencies, eslint, eslint-config-next, prettier, turbo, @types/node, typescript, typescript-eslint (+33 more)

### Community 7 - "domain.ts"

Cohesion: 0.05
Nodes (44): outcome(), ApplicabilityDecision, applicabilityDecisionSchema, catalogMetadata, CatalogRule, catalogRuleSchema, complianceRuleSchema, ConfidenceLevel (+36 more)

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

Cohesion: 0.13
Nodes (14): correlationIdFor(), createScanApiHandlers(), MAX_SCAN_API_BODY_BYTES, SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS, differentBody, makeApplication(), makeHandlers(), postgresPoolMock (+6 more)

### Community 14 - "document-corpus.test.ts"

Cohesion: 0.15
Nodes (13): Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Corpus offline documentale, Pubblicazioni e replay, applicableEu, collectedPrivacy, CORPUS_ORIGIN, CORPUS_TIME, DocumentaryScenario (+5 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "src/engine.ts"

Cohesion: 0.09
Nodes (32): Applicabilità, tempo e verifiche manuali, groupCountries(), JURISDICTION_GROUPS, JURISDICTION_REGISTRY_VERSION, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, ruleCatalog (+24 more)

### Community 18 - "contact-form/contact-form.test.ts"

Cohesion: 0.06
Nodes (46): Flusso additivo dei moduli di contatto, Selezione documentale multipagina, accesso(), ambiguousComplete(), combined(), contatti(), evaluate(), evaluatedJob() (+38 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.08
Nodes (25): import, types, import, types, import, types, dependencies, @site-compliance/shared (+17 more)

### Community 21 - "integration/retention.test.ts"

Cohesion: 0.11
Nodes (24): originOptions, sandbox, build(), sandbox, base, completeOld(), failOld(), hoursAgo() (+16 more)

### Community 22 - "zod"

Cohesion: 0.11
Nodes (18): dependencies, ipaddr.js, zod, exports, ./scan-api-v1, files, name, private (+10 more)

### Community 23 - "src/business.ts"

Cohesion: 0.19
Nodes (24): businessRuleMetadata, businessSources(), documentaryDefinition(), consentRuleMetadata, consentSources(), documentaryDefinition(), documentaryDefinition(), completePage() (+16 more)

### Community 24 - "compilerOptions"

Cohesion: 0.14
Nodes (13): compilerOptions, incremental, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 25 - "scanner-core/src/index.ts"

Cohesion: 0.20
Nodes (9): packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule, assembleScanReport(), request, packages_shared_dist_index_finding (+1 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.11
Nodes (23): countryCodeSchema, base, database, databaseSsl, databaseUrl, oneShot, parseDatabaseEnv(), parseEnv() (+15 more)

### Community 27 - "catalog.ts"

Cohesion: 0.24
Nodes (14): RuleDefinition, RuleEvaluator, decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls, Facts (+6 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (10): Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner, Trasporto HTTP e collector (+2 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.07
Nodes (38): packages_database_dist_index_repositoryunavailableerror, setup(), mapCreateScanRequestV1(), mapScanApplicationErrorV1(), mapScanDependencyUnavailableV1(), mapScanPayloadTooLargeV1(), Operation, presentCreateScanResultV1() (+30 more)

### Community 30 - "transport/index.ts"

Cohesion: 0.13
Nodes (12): createScanJob(), EvidenceCollector, createOriginPacer(), OriginPacer, OriginPacerOptions, collectorWithTransport(), createTransportEvidenceCollector(), limitations (+4 more)

### Community 31 - "parser.ts"

Cohesion: 0.09
Nodes (37): ancestorIn(), attr(), BusinessCategory, BusinessCounter, CHECKBOX_ROLES, collectConsent(), ConsentActionElement, ConsentCollection (+29 more)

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

Cohesion: 0.08
Nodes (35): LIMITATION_ENTRIES, LIMITATION_SOURCE, LocalizedLimitation, localizeLimitations(), NOT_OBSERVED_STATIC_NOTE, NOT_OBSERVED_STATIC_RULES, RULE_PRESENTATION, RulePresentation (+27 more)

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

### Community 56 - "packages_shared_dist_index_observedevidence"

Cohesion: 0.18
Nodes (16): Integrazione documentale 1.1.0, run(), check(), collect(), report(), request, buildSiteEvidenceIndex(), isPage() (+8 more)

### Community 63 - "one-shot.ts"

Cohesion: 0.07
Nodes (42): assertOneShotGuards(), createAllowlistRestrictedTransport(), createOneShotExecutor(), dryRunOneShot(), end(), env, logger, loadOneShotAllowlist() (+34 more)

### Community 64 - "html/business.ts"

Cohesion: 0.09
Nodes (36): sorted(), sorted(), BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation (+28 more)

### Community 65 - "consent-evaluation.ts"

Cohesion: 0.24
Nodes (14): consentDefinition(), completePage(), Consent, ConsentCoverage, containerActions(), coverage(), decision(), evaluateConsentInterfaceReview() (+6 more)

### Community 66 - "layout.tsx"

Cohesion: 0.25
Nodes (5): apps_web_src_app_globals, metadata, env, packages_shared_dist_index_product_name, ref_react

### Community 67 - "runtime-boundary.test.ts"

Cohesion: 0.13
Nodes (16): CONSENT_CATALOG_VERSION, CONSENT_SOURCE_REVIEW_DATE, index, input(), job(), DOCUMENT_CATALOG_VERSION, DOCUMENT_SOURCE_REVIEW_DATE, index (+8 more)

### Community 68 - "html.ts"

Cohesion: 0.09
Nodes (24): count, DocumentCandidate, documentCandidateSchema, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData (+16 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.14
Nodes (14): Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine implementato, Confine PostgreSQL, Coordinamento distribuito per origine, DNS, pinning e TLS, Health check, readiness e osservabilità, Job applicativi ed errori pubblici (+6 more)

### Community 70 - "preview-fixture.ts"

Cohesion: 0.21
Nodes (9): PreviewPage(), PreviewReportClient(), buildPreviewResource(), LIMITATIONS, Row, ROWS, packages_ui_dist_index, packages_ui_dist_index_alert (+1 more)

### Community 71 - "summary.test.ts"

Cohesion: 0.11
Nodes (22): CONFIDENCE_LABELS, FindingView, isTerminalScan(), OUTCOME_LABELS, RISK_LABELS, RuleRowView, SCAN_PHASE_LABELS, SCAN_STATUS_LABELS (+14 more)

### Community 72 - "contracts.ts"

Cohesion: 0.10
Nodes (23): execute(), CappedRobotsRequest, ConnectionMetadata, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS, SecureHttpDocument, SecureHttpProgress (+15 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.22
Nodes (9): Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Fatti, valutazioni e correzioni, Modello di conformità, Versionamento e riproducibilità, ComplianceRule, Finding (+1 more)

### Community 74 - "evidence-index.test.ts"

Cohesion: 0.47
Nodes (8): category(), collected(), home(), link(), page(), record(), transport(), packages_shared_dist_index_htmlevidencedata

### Community 75 - "business/business.test.ts"

Cohesion: 0.12
Nodes (17): home(), notice(), parse(), scenario(), evaluatedJob(), matrix, queuedJob(), BUSINESS_CORPUS_ORIGIN (+9 more)

### Community 76 - "html/index.ts"

Cohesion: 0.12
Nodes (27): ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES, CONTACT_FORM_VOCABULARY, ContactCheckboxObservation, contactCheckboxPurpose(), contactFieldCategory() (+19 more)

### Community 77 - "Persistenza PostgreSQL dei job"

Cohesion: 0.25
Nodes (8): Driver e configurazione, Idempotenza e acquisizione, Persistenza PostgreSQL dei job, Produzione futura, Retention e cancellazione automatica, Revisione statica del 20 settembre 2026, Schema e migrazioni, Sviluppo locale e verifiche

### Community 78 - "scan-api.ts"

Cohesion: 0.10
Nodes (10): HttpDescription, ScanApiGate, ScanApiHandlerOptions, packages_scanner_core_dist_application_http_v1_d, packages_scanner_core_dist_application_http_v1_d_mapcreatescanrequestv1, packages_scanner_core_dist_application_http_v1_d_mapscanapplicationerrorv1, packages_scanner_core_dist_application_http_v1_d_mapscandependencyunavailablev1, packages_scanner_core_dist_application_http_v1_d_mapscanpayloadtoolargev1 (+2 more)

### Community 79 - "daemon.ts"

Cohesion: 0.13
Nodes (19): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), abortableSleep(), backoff(), OwnershipLostError (+11 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.17
Nodes (18): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_HINT_ELEMENTS, CONSENT_TOKENS (+10 more)

### Community 82 - "report-presenter.tsx"

Cohesion: 0.12
Nodes (20): cardMeta(), formatDate(), outcomeTone, overallState, ReportView(), download(), ReportViewProps, FILTER_LABELS (+12 more)

### Community 83 - "consent-evidence.ts"

Cohesion: 0.10
Nodes (18): CONSENT_COLLECTION_LIMITS, ConsentAction, consentActionElementSchema, consentActionSchema, ConsentCandidateSource, consentCandidateSourceSchema, consentCollectionEvidenceSchema, consentContainerElementSchema (+10 more)

### Community 84 - "e2e-smoke.test.ts"

Cohesion: 0.13
Nodes (15): SCAN_CLIENT_COOKIE_NAME, ScanApiRequest, cleanup(), hasTestDatabase, nodeBodyToWeb(), pipeWebBody(), startHttpServer(), TerminalResource (+7 more)

### Community 85 - "business-evaluation.ts"

Cohesion: 0.20
Nodes (18): Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability(), indexEvidenceIds() (+10 more)

### Community 86 - "compose.ts"

Cohesion: 0.15
Nodes (12): handlers, createRealScanApiEntry(), createScanApiGate(), createSharedScanApiComposition(), globalState(), ScanApiGateDeps, scanQuotaConfigFromEnv(), SharedScanApiDependencies (+4 more)

### Community 87 - "packages_shared_dist_index"

Cohesion: 0.16
Nodes (15): evaluateLocalFixture(), packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, executor, request, evaluateConsentScanEvidence() (+7 more)

### Community 88 - "robots.ts"

Cohesion: 0.08
Nodes (29): RFC-3986, compilePattern(), decodePercentOctetsForRobots(), PATH_ALPHABET, PATTERN_ALPHABET, PatternCase, patternCases(), patternStrings() (+21 more)

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.16
Nodes (11): evaluatedJob(), markets, matrix, queuedJob(), context, CONSENT_CORPUS_ORIGIN, CONSENT_CORPUS_TIME, CONSENT_PRIVATE_MARKERS (+3 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.20
Nodes (18): completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability(), evaluateContactSendConfiguration() (+10 more)

### Community 91 - "crawler-etiquette.test.ts"

Cohesion: 0.18
Nodes (4): job, robotsOpts, StreamingRoute, ROBOTS_LIMITS

### Community 92 - "evaluateCatalog"

Cohesion: 0.23
Nodes (15): Flusso futuro e stato attuale, Smoke test end-to-end locale, BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, evaluateBusinessCatalog(), businessIndex, index, input() (+7 more)

### Community 93 - "parser.test.ts"

Cohesion: 0.22
Nodes (5): context, packages_shared_dist_index_consent_collection_limits, packages_shared_dist_index_consentevidencedata, packages_shared_dist_index_consentevidenceschema, packages_shared_dist_index_html_collection_limits

### Community 94 - "policy.ts"

Cohesion: 0.20
Nodes (12): candidateForLink(), CandidateLabel, DocumentCandidateMatch, link(), isConsentSettingsControl(), CANDIDATE_PRIORITY, candidateFor(), COMPANY_INDICATORS (+4 more)

### Community 95 - "postgres.ts"

Cohesion: 0.13
Nodes (30): CreateJobResult, JobMutationResult, ScanClaim, createMemoryScanRepository(), finalize(), mutate(), originOwned(), owned() (+22 more)

### Community 96 - "src/contact-form.ts"

Cohesion: 0.22
Nodes (13): technicalCatalog, CONTACT_FORM_CATALOG_VERSION, CONTACT_FORM_SOURCE_REVIEW_DATE, contactFormRuleMetadata, contactFormSendConfigurationRuleMetadata, contactFormSources(), businessIndex, contactIndex (+5 more)

### Community 97 - "polling.ts"

Cohesion: 0.36
Nodes (8): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast, WatchOutcome, watchScan()

### Community 98 - "ScanApiApplication"

Cohesion: 0.29
Nodes (4): ScanApiPoolEntry, readBodyLimited(), ScanApiApplication, Pool PostgreSQL condiviso del web

### Community 99 - "html/collector.ts"

Cohesion: 0.15
Nodes (17): Evidenze statiche per Cookie Policy e consenso, createStaticHtmlCollector(), HtmlCollectorDependencies, limitations, DiscoveredPage, emptyPageData(), makeHtmlEvidence(), ParsedHtmlPage (+9 more)

### Community 100 - "Architettura"

Cohesion: 0.22
Nodes (9): Application layer asincrono, Architettura, Catalogo 1.2.0 e baseline di consenso statica, Catalogo 1.3.0 e baseline aziendale statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Motore deterministico e decisione: nessuna AI a runtime (+1 more)

### Community 101 - "html/collector.test.ts"

Cohesion: 0.14
Nodes (12): Scansione one-shot controllata, HTML statico: quarto incremento, Parser scelto e limiti, Scansione one-shot controllata, harness(), job, DEFAULT_SCAN_LIMITS, DnsResolver (+4 more)

### Community 102 - "Contratto HTTP scansioni v1"

Cohesion: 0.25
Nodes (7): Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Errori pubblici, Identità anonima del client, Lettura futura: GET /api/v1/scans/{scanId}, Passo successivo, message()

### Community 103 - "postgres-transaction.test.ts"

Cohesion: 0.11
Nodes (19): sandbox, RepositoryUnavailableError, loadMigrations(), migrate(), Migration, prepareMigrations(), mapPostgresRepositoryError(), transientCodes (+11 more)

### Community 106 - "native.ts"

Cohesion: 0.16
Nodes (18): SecureTransportError, assertRemoteAddress(), checkAborted(), normalizedIp(), withDeadline(), singleHeader(), connect(), nativeIo (+10 more)

### Community 107 - "loop.test.ts"

Cohesion: 0.21
Nodes (8): execute(), Harness, makeLogger(), makeSleep(), reportFor(), startLoop(), packages_database_dist_index_originkeysha256, packages_shared_dist_index_observabilityentry

### Community 108 - "ScanRepository"

Cohesion: 0.13
Nodes (5): Lease, ownership e crash, ScanRepository, report(), Harness, repositoryContract()

### Community 109 - "business/index.ts"

Cohesion: 0.15
Nodes (16): packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, evaluateBusinessScanEvidence(), buildBusinessEvidenceIndex(), categoryOf(), collectedPages(), Draft, draftOf() (+8 more)

### Community 110 - "createPostgresScanRepository"

Cohesion: 0.42
Nodes (11): createPostgresScanRepository(), finalize(), mutate(), owned(), read(), decodeJobRow(), isRow(), submissionFingerprint() (+3 more)

### Community 111 - "clientScopeHash"

Cohesion: 0.50
Nodes (4): Quote distribuite sulla creazione, clientScopeHash(), Quote di creazione distribuite, Rate limiting della creazione scansioni

### Community 112 - "observability.ts"

Cohesion: 0.14
Nodes (14): attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields, phaseSchema (+6 more)

### Community 113 - "health/readiness.ts"

Cohesion: 0.24
Nodes (8): GET(), check, GET(), healthResponse(), createScanReadinessCheck(), ScanReadinessDependencies, withTimeout(), packages_shared_dist_index_parsewebenv

### Community 114 - "src/evaluate.ts"

Cohesion: 0.10
Nodes (23): historicalCatalog, evaluatedJob, ScanExecutorOptions, collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), packages_scanner_core_dist_application_index_d_scanexecutionerror, packages_scanner_core_dist_application_index_d_scanexecutor, packages_scanner_core_dist_business_index_d (+15 more)

### Community 115 - "fetchRobotsPolicy"

Cohesion: 0.57
Nodes (3): fetchRobotsPolicy(), parseRobotsRules(), RobotsIncrementalParser

### Community 116 - "index.tsx"

Cohesion: 0.05
Nodes (19): AlertProps, alertVariants, auditBar, auditText, AuditTone, BadgeProps, badgeVariants, ButtonProps (+11 more)

### Community 118 - "Confini e dipendenze"

Cohesion: 0.67
Nodes (3): Confini e dipendenze, Button(), Field()

### Community 119 - "app/page.tsx"

Cohesion: 0.09
Nodes (31): Flow, HomePage(), onSubmit(), startWatching(), HOW_IT_WORKS, PHASE_ORDER, phaseIndexOf(), WHAT_WE_CHECK (+23 more)

## Knowledge Gaps

- **832 isolated node(s):** `config`, `name`, `version`, `private`, `type` (+827 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1109 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **18 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.060) - this node is a cross-community bridge._
- **Why does `typescript` connect `ref_vitest` to `runtime-boundary.test.ts`, `package.json`?**
  _High betweenness centrality (0.042) - this node is a cross-community bridge._
- **Are the 12 inferred relationships involving `stableCompare()` (e.g. with `sorted()` and `sorted()`) actually correct?**
  _`stableCompare()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `config`, `name`, `version` to the rest of the system?**
  _832 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `worker/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12648221343873517 - nodes in this community are weakly interconnected._
- **Should `ref_vitest` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.047619047619047616 - nodes in this community are weakly interconnected._
