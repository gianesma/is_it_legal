# Graph Report - progetto (2026-09-21)

## Corpus Check

- 237 files · ~153,937 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 4, .example 3, .css 1)

## Summary

- 2093 nodes · 4380 edges · 118 communities (106 shown, 12 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 127 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `3761776e`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- worker/src/index.ts
- postgres.ts
- parseHtmlDocument
- ref_node_crypto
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
- src/engine.ts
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
- packages_shared_dist_index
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
- consent-evaluation.ts
- layout.tsx
- src/business.ts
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
- scan-api.test.ts
- daemon.ts
- html/consent.ts
- html/collector.ts
- consent-evidence.ts
- e2e-smoke.test.ts
- business-evaluation.ts
- compose.ts
- buildSiteEvidenceIndex
- robots.ts
- consent/consent.test.ts
- contact-form-evaluation.ts
- client.ts
- crawler-etiquette.test.ts
- application/index.ts
- policy.ts
- memory.ts
- src/contact-form.ts
- polling.ts
- ref_vitest
- evaluateScanEvidence
- quota-contract.ts
- html/collector.test.ts
- dependencies
- createPostgresPool
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- transport/index.ts
- devDependencies
- ScanRepository
- business/index.ts
- postgres-pool.ts
- scripts
- observability.ts
- ready/route.ts
- loop.test.ts
- business-index.test.ts
- Confini e dipendenze
- evidence-index.ts

## God Nodes (most connected - your core abstractions)

1. `parseHtmlDocument()` - 61 edges
2. `stableCompare()` - 27 edges
3. `evaluateCatalog()` - 26 edges
4. `SecureHttpUrl` - 24 edges
5. `SecureTransportError` - 23 edges
6. `buildSiteEvidenceIndex()` - 22 edges
7. `sha256()` - 22 edges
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
- `HTML statico: quarto incremento` --references--> `scanQuotaConfigFromEnv()` [INFERRED]
  docs/architecture.md → apps/web/src/lib/scan-api/compose.ts
- `Percorso della versione: default 1.3.0 e dispatch del worker` --references--> `summarizeScanResource()` [INFERRED]
  docs/architecture.md → apps/web/src/lib/scan-ui/summary.ts

## Import Cycles

- None detected.

## Communities (118 total, 12 thin omitted)

### Community 0 - "worker/src/index.ts"

Cohesion: 0.13
Nodes (16): createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions, WorkerHealthServerResult (+8 more)

### Community 1 - "postgres.ts"

Cohesion: 0.19
Nodes (13): CLAIM_NEXT_SQL, checkScanDatabaseReadiness(), parseScanRetentionConfig(), runScanRetention(), ScanRetentionConfig, ScanRetentionOutcome, base, value() (+5 more)

### Community 2 - "parseHtmlDocument"

Cohesion: 0.19
Nodes (21): parseEvidence(), parseEvidence(), businessTextExclusion(), parse(), parse(), page(), adjacent(), ancestor() (+13 more)

### Community 3 - "ref_node_crypto"

Cohesion: 0.23
Nodes (9): env, logger, runPostgresOnce(), mocks, packages_database_dist_postgres_d, packages_database_dist_postgres_d_createpostgrespool, packages_database_dist_postgres_d_createpostgresscanrepository, packages_scanner_core_dist_application_index_d_applicationresult (+1 more)

### Community 4 - "web/package.json"

Cohesion: 0.12
Nodes (16): react, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, @types/react, vitest, name, private (+8 more)

### Community 5 - "site-compliance-scanner"

Cohesion: 0.14
Nodes (14): Application layer e job, Buona condotta del crawler, Collector HTML statico, Comandi dalla root, Convenzioni, graphify, Health, readiness e osservabilità, Istruzioni locali dell'ambiente corrente (+6 more)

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

### Community 13 - "createPostgresScanRepository"

Cohesion: 0.35
Nodes (10): createPostgresScanRepository(), mutate(), owned(), read(), decodeJobRow(), isRow(), timestamp(), transition() (+2 more)

### Community 14 - "document-corpus.test.ts"

Cohesion: 0.14
Nodes (14): Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Corpus offline documentale, Pubblicazioni e replay, category(), applicableEu, collectedPrivacy, CORPUS_ORIGIN, CORPUS_TIME (+6 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "src/engine.test.ts"

Cohesion: 0.21
Nodes (11): check(), definition(), evidence(), input(), job, rule(), packages_rules_src_index_definecatalog, packages_rules_src_index_jurisdiction_groups (+3 more)

### Community 18 - "contact-form/contact-form.test.ts"

Cohesion: 0.06
Nodes (47): Flusso additivo dei moduli di contatto, accesso(), ambiguousComplete(), combined(), contatti(), evaluate(), evaluatedJob(), getForm() (+39 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.08
Nodes (25): import, types, import, types, import, types, dependencies, @site-compliance/shared (+17 more)

### Community 21 - "catalog.ts"

Cohesion: 0.22
Nodes (15): RuleDefinition, RuleEvaluator, decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls, Facts (+7 more)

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

Cohesion: 0.12
Nodes (17): packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule, assembleScanReport(), createScanJob(), EvidenceCollector (+9 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.11
Nodes (23): countryCodeSchema, base, database, databaseSsl, databaseUrl, oneShot, parseDatabaseEnv(), parseEnv() (+15 more)

### Community 27 - "src/engine.ts"

Cohesion: 0.20
Nodes (19): Flusso futuro e stato attuale, Smoke test end-to-end locale, Applicabilità, tempo e verifiche manuali, groupCountries(), jurisdictionWarnings(), resolveApplicability(), evaluateBusinessCatalog(), defineCatalog() (+11 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (10): Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner, Trasporto HTTP e collector (+2 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.13
Nodes (23): mapCreateScanRequestV1(), mapScanApplicationErrorV1(), mapScanDependencyUnavailableV1(), mapScanPayloadTooLargeV1(), Operation, presentCreateScanResultV1(), presentReadScanResultV1(), presentScanV1() (+15 more)

### Community 30 - "src/evaluate.ts"

Cohesion: 0.10
Nodes (24): historicalCatalog, evaluatedJob, ScanExecutorOptions, evaluateLocalFixture(), collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), packages_scanner_core_dist_application_index_d_scanexecutionerror, packages_scanner_core_dist_application_index_d_scanexecutor (+16 more)

### Community 31 - "parser.ts"

Cohesion: 0.08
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

### Community 41 - "packages_shared_dist_index"

Cohesion: 0.14
Nodes (21): base, completeOld(), failOld(), hoursAgo(), repository, sandbox, CreateJobResult, JobMutationResult (+13 more)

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

Cohesion: 0.15
Nodes (13): Application layer asincrono, Architettura, Catalogo 1.2.0 e baseline di consenso statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Evidenze statiche per Cookie Policy e consenso, HTML statico: quarto incremento (+5 more)

### Community 63 - "one-shot.ts"

Cohesion: 0.08
Nodes (38): assertOneShotGuards(), createAllowlistRestrictedTransport(), createOneShotExecutor(), dryRunOneShot(), end(), loadOneShotAllowlist(), normalizeOneShotHostname(), ONE_SHOT_CATALOG_VERSION (+30 more)

### Community 64 - "html/business.ts"

Cohesion: 0.10
Nodes (31): BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation, businessIdentifierSignals(), BusinessLabel (+23 more)

### Community 65 - "consent-evaluation.ts"

Cohesion: 0.20
Nodes (16): consentDefinition(), completePage(), Consent, ConsentCoverage, containerActions(), coverage(), decision(), evaluateConsentInterfaceReview() (+8 more)

### Community 66 - "layout.tsx"

Cohesion: 0.20
Nodes (6): config, apps_web_src_app_globals, metadata, env, packages_shared_dist_index_product_name, next

### Community 67 - "src/business.ts"

Cohesion: 0.11
Nodes (32): JURISDICTION_REGISTRY_VERSION, BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, businessRuleMetadata, businessSources(), businessIndex, index, input() (+24 more)

### Community 68 - "html.ts"

Cohesion: 0.09
Nodes (24): count, DocumentCandidate, documentCandidateSchema, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData (+16 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.15
Nodes (13): Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine implementato, Confine PostgreSQL, DNS, pinning e TLS, Health check, readiness e osservabilità, Job applicativi ed errori pubblici, Limiti effettivi (+5 more)

### Community 70 - "Contratto HTTP scansioni v1"

Cohesion: 0.25
Nodes (7): Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Errori pubblici, Identità anonima del client, Lettura futura: GET /api/v1/scans/{scanId}, Passo successivo, message()

### Community 71 - "page.tsx"

Cohesion: 0.11
Nodes (22): Flow, CONFIDENCE_LABELS, FindingView, isTerminalScan(), OUTCOME_LABELS, RISK_LABELS, RuleRowView, SCAN_PHASE_LABELS (+14 more)

### Community 72 - "contracts.ts"

Cohesion: 0.14
Nodes (24): ConnectionMetadata, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS, SecureHttpDocument, SecureHttpProgress, SecureHttpResponse, SecureTransportError (+16 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.29
Nodes (7): Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Modello di conformità, Selezione documentale multipagina, Versionamento e riproducibilità, ComplianceRule

### Community 74 - "evidence-index.test.ts"

Cohesion: 0.57
Nodes (7): collected(), home(), link(), page(), record(), transport(), packages_shared_dist_index_htmlevidencedata

### Community 75 - "business/business.test.ts"

Cohesion: 0.19
Nodes (11): evaluatedJob(), matrix, queuedJob(), BUSINESS_CORPUS_ORIGIN, BUSINESS_CORPUS_TIME, BUSINESS_PRIVATE_MARKERS, businessCorpus, BusinessScenario (+3 more)

### Community 76 - "html/index.ts"

Cohesion: 0.10
Nodes (31): ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES, CONTACT_FORM_VOCABULARY, ContactCheckboxObservation, contactCheckboxPurpose(), contactFieldCategory() (+23 more)

### Community 77 - "Persistenza PostgreSQL dei job"

Cohesion: 0.17
Nodes (12): Quote distribuite sulla creazione, clientScopeHash(), Driver e configurazione, Idempotenza e acquisizione, Persistenza PostgreSQL dei job, Produzione futura, Quote di creazione distribuite, Retention e cancellazione automatica (+4 more)

### Community 78 - "scan-api.test.ts"

Cohesion: 0.05
Nodes (27): handlers, handlers, correlationIdFor(), createScanApiHandlers(), HttpDescription, MAX_SCAN_API_BODY_BYTES, readBodyLimited(), SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS (+19 more)

### Community 79 - "daemon.ts"

Cohesion: 0.14
Nodes (18): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), abortableSleep(), backoff(), OwnershipLostError (+10 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.17
Nodes (19): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_HINT_ELEMENTS, CONSENT_TOKENS (+11 more)

### Community 82 - "html/collector.ts"

Cohesion: 0.13
Nodes (19): createStaticHtmlCollector(), HtmlCollectorDependencies, limitations, collectOfflinePages(), DiscoveredPage, emptyPageData(), makeHtmlEvidence(), ParsedHtmlPage (+11 more)

### Community 83 - "consent-evidence.ts"

Cohesion: 0.10
Nodes (18): CONSENT_COLLECTION_LIMITS, ConsentAction, consentActionElementSchema, consentActionSchema, ConsentCandidateSource, consentCandidateSourceSchema, consentCollectionEvidenceSchema, consentContainerElementSchema (+10 more)

### Community 84 - "e2e-smoke.test.ts"

Cohesion: 0.13
Nodes (15): SCAN_CLIENT_COOKIE_NAME, ScanApiRequest, cleanup(), hasTestDatabase, nodeBodyToWeb(), pipeWebBody(), startHttpServer(), TerminalResource (+7 more)

### Community 85 - "business-evaluation.ts"

Cohesion: 0.18
Nodes (19): Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability(), indexEvidenceIds() (+11 more)

### Community 86 - "compose.ts"

Cohesion: 0.12
Nodes (17): createScanReadinessCheck(), withTimeout(), createRealScanApiEntry(), createScanApiGate(), createSharedScanApiComposition(), globalState(), ScanApiGateDeps, ScanApiPoolEntry (+9 more)

### Community 87 - "buildSiteEvidenceIndex"

Cohesion: 0.17
Nodes (13): packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, evaluateBusinessScanEvidence(), evaluateConsentScanEvidence() (+5 more)

### Community 88 - "robots.ts"

Cohesion: 0.08
Nodes (30): RFC-3986, CappedRobotsRequest, compilePattern(), decodePercentOctetsForRobots(), PATH_ALPHABET, PATTERN_ALPHABET, PatternCase, patternCases() (+22 more)

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.15
Nodes (12): evaluatedJob(), markets, matrix, queuedJob(), context, CONSENT_CORPUS_ORIGIN, CONSENT_CORPUS_TIME, CONSENT_PRIVATE_MARKERS (+4 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.11
Nodes (29): JURISDICTION_GROUPS, SUPPORTED_COUNTRIES, ruleCatalog, completePage(), Contact, ContactCoverage, coverage(), decision() (+21 more)

### Community 91 - "client.ts"

Cohesion: 0.15
Nodes (20): HomePage(), onSubmit(), startWatching(), isAbortError(), readScan(), submitScan(), SubmitScanInput, SubmitScanResult (+12 more)

### Community 92 - "crawler-etiquette.test.ts"

Cohesion: 0.12
Nodes (12): Scansione one-shot controllata, Scansione one-shot controllata, job, robotsOpts, StreamingRoute, ROBOTS_LIMITS, DEFAULT_SCAN_LIMITS, DnsResolver (+4 more)

### Community 93 - "application/index.ts"

Cohesion: 0.14
Nodes (15): packages_database_dist_index_repositoryunavailableerror, executor, request, setup(), ApplicationResult, createScanApplication(), sanitizeScanFailure(), ScanExecutionError (+7 more)

### Community 94 - "policy.ts"

Cohesion: 0.22
Nodes (12): candidateForLink(), CandidateLabel, DocumentCandidateMatch, link(), CANDIDATE_PRIORITY, candidateFor(), COMPANY_INDICATORS, DOCUMENT_INDICATORS (+4 more)

### Community 95 - "memory.ts"

Cohesion: 0.26
Nodes (10): createMemoryScanRepository(), mutate(), owned(), BOUNDS, DEFAULT_SCAN_QUOTA_LIMITS, originKeySha256(), parseScanQuotaConfig(), ScanQuotaConfig (+2 more)

### Community 96 - "src/contact-form.ts"

Cohesion: 0.21
Nodes (13): CONTACT_FORM_CATALOG_VERSION, CONTACT_FORM_SOURCE_REVIEW_DATE, contactFormRuleMetadata, contactFormSendConfigurationRuleMetadata, contactFormSources(), businessIndex, contactIndex, index (+5 more)

### Community 97 - "polling.ts"

Cohesion: 0.31
Nodes (9): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast, WatchOutcome, watchScan() (+1 more)

### Community 98 - "ref_vitest"

Cohesion: 0.22
Nodes (9): submissionFingerprint(), row(), driver, job(), report(), time, Harness, repositoryContract() (+1 more)

### Community 99 - "evaluateScanEvidence"

Cohesion: 0.20
Nodes (10): MVP deterministico senza AI, Integrazione documentale 1.1.0, job(), failure(), run(), check(), collect(), report() (+2 more)

### Community 100 - "quota-contract.ts"

Cohesion: 0.23
Nodes (9): build(), sandbox, ScanQuotaLimits, originB(), QUOTA_BASE_LIMITS, quotaContract(), QuotaHarnessFactory, scopeA (+1 more)

### Community 101 - "html/collector.test.ts"

Cohesion: 0.10
Nodes (15): execute(), harness(), job, TlsMetadata, documentType(), fixture(), request, createTransport() (+7 more)

### Community 102 - "dependencies"

Cohesion: 0.25
Nodes (8): dependencies, next, react, react-dom, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, @site-compliance/ui

### Community 103 - "createPostgresPool"

Cohesion: 0.19
Nodes (10): databaseEnv, createPostgresPool(), env, createPostgresTestSandbox(), createPool(), packages_shared_dist_index_parsepostgresenv, packages_shared_dist_index_parseretentionenv, packages_shared_dist_index_parsetestdatabaseenv (+2 more)

### Community 106 - "transport/index.ts"

Cohesion: 0.21
Nodes (8): createOriginPacer(), OriginPacer, OriginPacerOptions, TransportOptions, createSecureHttpTransport(), nativeIo, mocks, sockets

### Community 107 - "devDependencies"

Cohesion: 0.29
Nodes (7): devDependencies, postcss, tailwindcss, @tailwindcss/postcss, @types/react, @types/react-dom, vitest

### Community 109 - "business/index.ts"

Cohesion: 0.14
Nodes (16): Catalogo 1.3.0 e baseline aziendale statica, buildBusinessEvidenceIndex(), categoryOf(), collectedPages(), Draft, draftOf(), outcomeOf(), sorted() (+8 more)

### Community 110 - "postgres-pool.ts"

Cohesion: 0.21
Nodes (10): sandbox, RepositoryUnavailableError, loadMigrations(), migrate(), Migration, prepareMigrations(), mapPostgresRepositoryError(), transientCodes (+2 more)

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

Cohesion: 0.18
Nodes (13): evaluateCollectedEvidence(), execute(), Harness, makeLogger(), makeSleep(), reportFor(), startLoop(), createOfflineFixtureExecutor() (+5 more)

### Community 115 - "business-index.test.ts"

Cohesion: 0.38
Nodes (4): home(), notice(), parse(), scenario()

### Community 116 - "Confini e dipendenze"

Cohesion: 0.50
Nodes (4): Confini e dipendenze, Button(), Field(), ref_react

### Community 117 - "evidence-index.ts"

Cohesion: 0.40
Nodes (4): safeUrl(), sorted(), packages_shared_dist_index_documentcandidateschema, packages_shared_dist_index_sitedocumentcandidate

## Knowledge Gaps

- **786 isolated node(s):** `config`, `name`, `version`, `private`, `type` (+781 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1024 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `typescript` connect `package.json` to `src/business.ts`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Why does `pg` connect `postgres.ts` to `database/package.json`, `ref_vitest`, `postgres-pool.ts`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Are the 12 inferred relationships involving `stableCompare()` (e.g. with `sorted()` and `sorted()`) actually correct?**
  _`stableCompare()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `config`, `name`, `version` to the rest of the system?**
  _786 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `worker/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12648221343873517 - nodes in this community are weakly interconnected._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
