# Graph Report - progetto (2026-09-21)

## Corpus Check

- 230 files · ~144,298 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 4, .example 3, .css 1)

## Summary

- 2023 nodes · 4225 edges · 116 communities (103 shown, 13 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 127 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `37ea1bb9`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- worker/src/index.ts
- integration/retention.test.ts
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
- createPostgresScanRepository
- document-corpus.test.ts
- compilerOptions
- tasks
- src/engine.ts
- contact-form/contact-form.test.ts
- ui/package.json
- rules/package.json
- packages_shared_dist_index
- shared/package.json
- document-evaluation.ts
- compilerOptions
- scanner-core/src/index.ts
- shared/src/env.ts
- html.ts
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
- postgres.ts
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
- redactHtmlUrl
- graphify reference: GitHub clone and cross-repo merge
- graphify reference: transcribe video and audio
- extraction-spec.md
- one-shot.ts
- html/business.ts
- consent-evaluation.ts
- layout.tsx
- src/business.ts
- transport/engine.test.ts
- Sicurezza dello scanner HTTP
- Contratto HTTP scansioni v1
- summary.test.ts
- native.ts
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
- ref_vitest
- consent/consent.test.ts
- contact-form-evaluation.ts
- client.ts
- transport/engine.ts
- contracts.ts
- policy.ts
- evaluateScanEvidence
- src/contact-form.ts
- polling.ts
- postgres-transaction.test.ts
- transport/collector.ts
- HomePage
- html/collector.test.ts
- clientScopeHash
- narrowScanLimits
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- scans/route.ts
- scan-api.test.ts
- ScanRepository
- business/index.ts
- postgres-pool.ts
- page.tsx
- observability.ts
- ready/route.ts
- loop.test.ts
- ScanApiApplication

## God Nodes (most connected - your core abstractions)

1. `parseHtmlDocument()` - 61 edges
2. `stableCompare()` - 27 edges
3. `evaluateCatalog()` - 26 edges
4. `buildSiteEvidenceIndex()` - 22 edges
5. `sha256()` - 22 edges
6. `SecureHttpUrl` - 22 edges
7. `SecureTransportError` - 21 edges
8. `collectConsent()` - 20 edges
9. `evaluateScanEvidence()` - 19 edges
10. `createPostgresScanRepository()` - 18 edges

## Surprising Connections (you probably didn't know these)

- `Selezione documentale multipagina` --references--> `observed()` [INFERRED]
  docs/compliance-model.md → packages/scanner-core/src/html/contact-form-corpus.test.ts
- `Valutazione offline, senza AI` --references--> `evaluateScanEvidence()` [INFERRED]
  README.md → packages/scanner-core/src/index.ts
- `Applicabilità, tempo e verifiche manuali` --references--> `TargetMarket` [INFERRED]
  docs/compliance-model.md → packages/shared/src/domain.ts
- `Percorso della versione: default 1.3.0 e dispatch del worker` --references--> `summarizeScanResource()` [INFERRED]
  docs/architecture.md → apps/web/src/lib/scan-ui/summary.ts
- `Errori pubblici` --references--> `RepositoryUnavailableError` [INFERRED]
  docs/scan-api-v1.md → packages/database/src/errors.ts

## Import Cycles

- None detected.

## Communities (116 total, 13 thin omitted)

### Community 0 - "worker/src/index.ts"

Cohesion: 0.13
Nodes (16): createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions, WorkerHealthServerResult (+8 more)

### Community 1 - "integration/retention.test.ts"

Cohesion: 0.20
Nodes (12): base, completeOld(), failOld(), hoursAgo(), repository, sandbox, parseScanRetentionConfig(), runScanRetention() (+4 more)

### Community 2 - "parseHtmlDocument"

Cohesion: 0.19
Nodes (16): home(), notice(), parse(), scenario(), parseEvidence(), parseEvidence(), parse(), parse() (+8 more)

### Community 3 - "run-once.ts"

Cohesion: 0.30
Nodes (10): evaluateCollectedEvidence(), runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture(), packages_database_dist_index, packages_database_dist_index_creatememoryscanrepository, packages_scanner_core_dist_application_index_d (+2 more)

### Community 4 - "web/package.json"

Cohesion: 0.05
Nodes (38): dependencies, next, react, react-dom, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, @site-compliance/ui (+30 more)

### Community 5 - "site-compliance-scanner"

Cohesion: 0.15
Nodes (13): Application layer e job, Collector HTML statico, Comandi dalla root, Convenzioni, graphify, Health, readiness e osservabilità, Istruzioni locali dell'ambiente corrente, Obiettivo e limiti (+5 more)

### Community 6 - "package.json"

Cohesion: 0.05
Nodes (41): devDependencies, eslint, eslint-config-next, prettier, turbo, @types/node, typescript, typescript-eslint (+33 more)

### Community 7 - "domain.ts"

Cohesion: 0.05
Nodes (42): ApplicabilityDecision, applicabilityDecisionSchema, catalogMetadata, CatalogRule, catalogRuleSchema, complianceRuleSchema, ConfidenceLevel, confidenceLevelSchema (+34 more)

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

### Community 13 - "createPostgresScanRepository"

Cohesion: 0.50
Nodes (8): createPostgresScanRepository(), mutate(), owned(), read(), decodeJobRow(), isRow(), submissionFingerprint(), timestamp()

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

Cohesion: 0.11
Nodes (32): Applicabilità, tempo e verifiche manuali, groupCountries(), JURISDICTION_GROUPS, JURISDICTION_REGISTRY_VERSION, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, defineCatalog() (+24 more)

### Community 18 - "contact-form/contact-form.test.ts"

Cohesion: 0.06
Nodes (46): Flusso additivo dei moduli di contatto, accesso(), ambiguousComplete(), combined(), contatti(), evaluate(), evaluatedJob(), getForm() (+38 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.08
Nodes (25): import, types, import, types, import, types, dependencies, @site-compliance/shared (+17 more)

### Community 21 - "packages_shared_dist_index"

Cohesion: 0.12
Nodes (25): ruleCatalog, RuleDefinition, AutomaticDecision, EvaluationContext, packages_rules_src_index_rulecatalog, RuleEvaluator, context, evidence (+17 more)

### Community 22 - "shared/package.json"

Cohesion: 0.11
Nodes (18): dependencies, ipaddr.js, zod, exports, ./scan-api-v1, files, name, private (+10 more)

### Community 23 - "document-evaluation.ts"

Cohesion: 0.33
Nodes (12): documentaryDefinition(), documentaryDefinition(), documentaryDefinition(), completePage(), coverage(), decision(), evaluateFormPrivacy(), evaluatePrivacyDiscovery() (+4 more)

### Community 24 - "compilerOptions"

Cohesion: 0.14
Nodes (13): compilerOptions, incremental, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 25 - "scanner-core/src/index.ts"

Cohesion: 0.14
Nodes (15): Flusso futuro e stato attuale, Smoke test end-to-end locale, packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule, assembleScanReport() (+7 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.14
Nodes (19): countryCodeSchema, base, database, databaseSsl, databaseUrl, oneShot, parseDatabaseEnv(), parseEnv() (+11 more)

### Community 27 - "html.ts"

Cohesion: 0.08
Nodes (26): count, DocumentCandidate, documentCandidateSchema, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData (+18 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.17
Nodes (11): signal(), Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner (+3 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.07
Nodes (39): packages_database_dist_index_repositoryunavailableerror, executor, request, setup(), mapCreateScanRequestV1(), mapScanApplicationErrorV1(), mapScanDependencyUnavailableV1(), mapScanPayloadTooLargeV1() (+31 more)

### Community 30 - "src/evaluate.ts"

Cohesion: 0.11
Nodes (22): historicalCatalog, evaluatedJob, evaluateLocalFixture(), collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), packages_scanner_core_dist_application_index_d_scanexecutionerror, packages_scanner_core_dist_application_index_d_scanexecutor, packages_scanner_core_dist_business_index_d (+14 more)

### Community 31 - "parser.ts"

Cohesion: 0.08
Nodes (38): ancestorIn(), attr(), BusinessCategory, BusinessCounter, CHECKBOX_ROLES, collectConsent(), ConsentActionElement, ConsentCollection (+30 more)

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

### Community 41 - "postgres.ts"

Cohesion: 0.17
Nodes (23): CreateJobResult, JobMutationResult, ScanClaim, createMemoryScanRepository(), mutate(), owned(), CLAIM_NEXT_SQL, BOUNDS (+15 more)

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

### Community 56 - "redactHtmlUrl"

Cohesion: 0.12
Nodes (16): Application layer asincrono, Architettura, Catalogo 1.2.0 e baseline di consenso statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Evidenze statiche per Cookie Policy e consenso, Integrazione documentale 1.1.0 (+8 more)

### Community 63 - "one-shot.ts"

Cohesion: 0.07
Nodes (42): assertOneShotGuards(), createAllowlistRestrictedTransport(), createOneShotExecutor(), dryRunOneShot(), env, logger, loadOneShotAllowlist(), normalizeOneShotHostname() (+34 more)

### Community 64 - "html/business.ts"

Cohesion: 0.08
Nodes (40): sorted(), sorted(), BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation (+32 more)

### Community 65 - "consent-evaluation.ts"

Cohesion: 0.20
Nodes (16): consentDefinition(), completePage(), Consent, ConsentCoverage, containerActions(), coverage(), decision(), evaluateConsentInterfaceReview() (+8 more)

### Community 66 - "layout.tsx"

Cohesion: 0.17
Nodes (9): config, apps_web_src_app_globals, metadata, Confini e dipendenze, packages_shared_dist_index_product_name, Button(), Field(), next (+1 more)

### Community 67 - "src/business.ts"

Cohesion: 0.12
Nodes (30): BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, businessRuleMetadata, businessSources(), businessIndex, index, input(), job() (+22 more)

### Community 68 - "transport/engine.test.ts"

Cohesion: 0.29
Nodes (6): execute(), SecureHttpRequest, harness(), input(), response(), tls

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.17
Nodes (12): Collector HTML: buffer, navigazione e minimizzazione, Confine implementato, Confine PostgreSQL, DNS, pinning e TLS, Health check, readiness e osservabilità, Job applicativi ed errori pubblici, Limiti effettivi, Minimizzazione, errori ed evidenze (+4 more)

### Community 70 - "Contratto HTTP scansioni v1"

Cohesion: 0.25
Nodes (7): Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Errori pubblici, Identità anonima del client, Lettura futura: GET /api/v1/scans/{scanId}, Passo successivo, message()

### Community 71 - "summary.test.ts"

Cohesion: 0.13
Nodes (18): CONFIDENCE_LABELS, FindingView, OUTCOME_LABELS, RISK_LABELS, RuleRowView, SCAN_PHASE_LABELS, SCAN_STATUS_LABELS, ScanSummaryView (+10 more)

### Community 72 - "native.ts"

Cohesion: 0.24
Nodes (13): SecureTransportError, assertRemoteAddress(), checkAborted(), normalizedIp(), withDeadline(), singleHeader(), connect(), noDataAsEmpty() (+5 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.20
Nodes (10): Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Fatti, valutazioni e correzioni, Modello di conformità, Selezione documentale multipagina, Versionamento e riproducibilità, ComplianceRule (+2 more)

### Community 74 - "evidence-index.test.ts"

Cohesion: 0.57
Nodes (7): collected(), home(), link(), page(), record(), transport(), packages_shared_dist_index_htmlevidencedata

### Community 75 - "business/business.test.ts"

Cohesion: 0.23
Nodes (9): evaluatedJob(), matrix, queuedJob(), BUSINESS_CORPUS_ORIGIN, BUSINESS_CORPUS_TIME, BUSINESS_PRIVATE_MARKERS, businessCorpus, BusinessScenario (+1 more)

### Community 76 - "html/index.ts"

Cohesion: 0.10
Nodes (32): DocumentCandidateMatch, ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES, CONTACT_FORM_VOCABULARY, ContactCheckboxObservation, contactCheckboxPurpose() (+24 more)

### Community 77 - "Persistenza PostgreSQL dei job"

Cohesion: 0.25
Nodes (8): Driver e configurazione, Idempotenza e acquisizione, Persistenza PostgreSQL dei job, Produzione futura, Retention e cancellazione automatica, Revisione statica del 20 settembre 2026, Schema e migrazioni, Sviluppo locale e verifiche

### Community 78 - "scan-api.ts"

Cohesion: 0.08
Nodes (11): handlers, HttpDescription, ScanApiGate, ScanApiHandlerOptions, packages_scanner_core_dist_application_http_v1_d, packages_scanner_core_dist_application_http_v1_d_mapcreatescanrequestv1, packages_scanner_core_dist_application_http_v1_d_mapscanapplicationerrorv1, packages_scanner_core_dist_application_http_v1_d_mapscandependencyunavailablev1 (+3 more)

### Community 79 - "daemon.ts"

Cohesion: 0.15
Nodes (17): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), abortableSleep(), backoff(), OwnershipLostError (+9 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.17
Nodes (18): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_HINT_ELEMENTS, CONSENT_TOKENS (+10 more)

### Community 82 - "html/collector.ts"

Cohesion: 0.13
Nodes (17): createStaticHtmlCollector(), HtmlCollectorDependencies, limitations, DiscoveredPage, emptyPageData(), makeHtmlEvidence(), ParsedHtmlPage, navigationExclusion() (+9 more)

### Community 83 - "consent-evidence.ts"

Cohesion: 0.10
Nodes (18): CONSENT_COLLECTION_LIMITS, ConsentAction, consentActionElementSchema, consentActionSchema, ConsentCandidateSource, consentCandidateSourceSchema, consentCollectionEvidenceSchema, consentContainerElementSchema (+10 more)

### Community 84 - "e2e-smoke.test.ts"

Cohesion: 0.13
Nodes (15): SCAN_CLIENT_COOKIE_NAME, ScanApiRequest, cleanup(), hasTestDatabase, nodeBodyToWeb(), pipeWebBody(), startHttpServer(), TerminalResource (+7 more)

### Community 85 - "business-evaluation.ts"

Cohesion: 0.15
Nodes (22): evaluateBusinessCatalog(), Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability() (+14 more)

### Community 86 - "compose.ts"

Cohesion: 0.11
Nodes (19): env, createScanReadinessCheck(), withTimeout(), createRealScanApiEntry(), createScanApiGate(), createSharedScanApiComposition(), globalState(), ScanApiGateDeps (+11 more)

### Community 87 - "evidence-index.ts"

Cohesion: 0.17
Nodes (16): packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, evaluateConsentScanEvidence(), buildSiteEvidenceIndex() (+8 more)

### Community 88 - "ref_vitest"

Cohesion: 0.18
Nodes (7): acquired(), job(), inspect(), packages_shared_dist_index_scansubmissionschema, packages_shared_dist_index_summarizeevaluations, typescript, ref_vitest

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.15
Nodes (12): evaluatedJob(), markets, matrix, queuedJob(), context, CONSENT_CORPUS_ORIGIN, CONSENT_CORPUS_TIME, CONSENT_PRIVATE_MARKERS (+4 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.20
Nodes (18): completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability(), evaluateContactSendConfiguration() (+10 more)

### Community 91 - "client.ts"

Cohesion: 0.18
Nodes (14): isAbortError(), submitScan(), SubmitScanInput, SubmitScanResult, input, jsonResponse(), problemResponse(), queuedResource (+6 more)

### Community 92 - "transport/engine.ts"

Cohesion: 0.33
Nodes (8): DEFAULT_SCAN_LIMITS, DnsResolver, ScanLimits, validateDestination(), validateRedirect(), redirectStatuses, packages_shared_dist_index_ispublicip, packages_shared_dist_index_parsepublichttpurl

### Community 93 - "contracts.ts"

Cohesion: 0.13
Nodes (13): ConnectionMetadata, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS, SecureHttpDocument, SecureHttpProgress, SecureHttpResponse, TlsMetadata (+5 more)

### Community 94 - "policy.ts"

Cohesion: 0.31
Nodes (10): candidateForLink(), CandidateLabel, link(), isConsentSettingsControl(), CANDIDATE_PRIORITY, candidateFor(), DOCUMENT_INDICATORS, normalizeWords() (+2 more)

### Community 95 - "evaluateScanEvidence"

Cohesion: 0.23
Nodes (10): MVP deterministico senza AI, job(), failure(), run(), check(), collect(), report(), request (+2 more)

### Community 96 - "src/contact-form.ts"

Cohesion: 0.23
Nodes (12): CONTACT_FORM_CATALOG_VERSION, CONTACT_FORM_SOURCE_REVIEW_DATE, contactFormRuleMetadata, contactFormSendConfigurationRuleMetadata, contactFormSources(), businessIndex, contactIndex, index (+4 more)

### Community 97 - "polling.ts"

Cohesion: 0.31
Nodes (9): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast, WatchOutcome, watchScan() (+1 more)

### Community 98 - "postgres-transaction.test.ts"

Cohesion: 0.13
Nodes (17): build(), sandbox, row(), driver, ScanQuotaLimits, job(), report(), time (+9 more)

### Community 99 - "transport/collector.ts"

Cohesion: 0.21
Nodes (10): collectorWithTransport(), createTransportEvidenceCollector(), limitations, createTransport(), createSecureHttpTransport(), packages_scanner_core_src_transport_index_securehttpurl, nativeIo, mocks (+2 more)

### Community 100 - "HomePage"

Cohesion: 0.53
Nodes (6): HomePage(), onSubmit(), startWatching(), readScan(), isTerminalScan(), summarizeScanResource()

### Community 101 - "html/collector.test.ts"

Cohesion: 0.20
Nodes (4): harness(), job, NetworkIo, packages_shared_dist_index_contactformevidenceschema

### Community 102 - "clientScopeHash"

Cohesion: 0.50
Nodes (4): Quote distribuite sulla creazione, clientScopeHash(), Quote di creazione distribuite, Rate limiting della creazione scansioni

### Community 103 - "narrowScanLimits"

Cohesion: 0.67
Nodes (3): Scansione one-shot controllata, Scansione one-shot controllata, narrowScanLimits()

### Community 107 - "scan-api.test.ts"

Cohesion: 0.14
Nodes (13): correlationIdFor(), createScanApiHandlers(), MAX_SCAN_API_BODY_BYTES, SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS, differentBody, makeApplication(), makeHandlers(), postgresPoolMock (+5 more)

### Community 109 - "business/index.ts"

Cohesion: 0.15
Nodes (15): Catalogo 1.3.0 e baseline aziendale statica, evaluateBusinessScanEvidence(), buildBusinessEvidenceIndex(), categoryOf(), collectedPages(), Draft, draftOf(), outcomeOf() (+7 more)

### Community 110 - "postgres-pool.ts"

Cohesion: 0.11
Nodes (23): databaseEnv, sandbox, RepositoryUnavailableError, loadMigrations(), migrate(), Migration, prepareMigrations(), mapPostgresRepositoryError() (+15 more)

### Community 111 - "page.tsx"

Cohesion: 0.28
Nodes (6): Flow, SUPPORTED_COUNTRIES, TargetMarketSelection, packages_ui_dist_index, packages_ui_dist_index_button, packages_ui_dist_index_field

### Community 112 - "observability.ts"

Cohesion: 0.14
Nodes (14): attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields, phaseSchema (+6 more)

### Community 113 - "ready/route.ts"

Cohesion: 0.29
Nodes (5): GET(), check, GET(), healthResponse(), ScanReadinessDependencies

### Community 114 - "loop.test.ts"

Cohesion: 0.24
Nodes (7): execute(), Harness, makeLogger(), makeSleep(), reportFor(), startLoop(), packages_shared_dist_index_observabilityentry

### Community 115 - "ScanApiApplication"

Cohesion: 0.29
Nodes (4): ScanApiPoolEntry, readBodyLimited(), ScanApiApplication, Pool PostgreSQL condiviso del web

## Knowledge Gaps

- **768 isolated node(s):** `config`, `name`, `version`, `private`, `type` (+763 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 988 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **13 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.035) - this node is a cross-community bridge._
- **Why does `ScanRepository` connect `ScanRepository` to `postgres.ts`, `postgres-transaction.test.ts`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **Are the 12 inferred relationships involving `stableCompare()` (e.g. with `sorted()` and `sorted()`) actually correct?**
  _`stableCompare()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `config`, `name`, `version` to the rest of the system?**
  _768 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `worker/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12648221343873517 - nodes in this community are weakly interconnected._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.05128205128205128 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.048726467331118496 - nodes in this community are weakly interconnected._
