# Graph Report - progetto (2026-10-07)

## Corpus Check

- 360 files · ~285,922 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 17 file(s) not represented in the graph (top: (none) 5, .woff2 4, .example 3)

## Summary

- 3244 nodes · 6722 edges · 177 communities (141 shown, 36 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 257 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `7e39c3df`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- scan-page-client.tsx
- integration/retention.test.ts
- preflight.ts
- packages_shared_dist_index
- web/package.json
- site-compliance-scanner
- package.json
- domain.ts
- scanner-core/package.json
- database/package.json
- What You Must Do When Invoked
- contact-form-evidence.ts
- worker/package.json
- origin-lease.test.ts
- document-corpus.test.ts
- compilerOptions
- tasks
- business/business.test.ts
- contact-form/contact-form.test.ts
- ui/package.json
- rules/package.json
- auth-api.test.ts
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
- Architettura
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
- report-preview.ts
- consent-evidence.ts
- Sicurezza dello scanner HTTP
- report-pdf.test.ts
- summary.test.ts
- entitlement.ts
- Modello di conformità
- contact-form-corpus.test.ts
- scan-lifecycle.ts
- html/index.ts
- unlock-funnel.test.tsx
- scan-api.ts
- daemon.ts
- resend-email-sender.test.ts
- html/consent.ts
- account.ts
- contact-form/index.ts
- composition.ts
- business-evaluation.ts
- compose.ts
- scan-flow.test.tsx
- robots.ts
- consent/consent.test.ts
- contact-form-evaluation.ts
- crawler-etiquette.test.ts
- src/business.test.ts
- Runbook operativo
- production-surface.test.ts
- postgres.ts
- checkout.ts
- app/page.tsx
- renderReportPdf
- ref_vitest
- ScanRepository
- evidence-index.ts
- src/contact-form.ts
- ref_node_fs
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- application.test.ts
- compose.test.ts
- createMemoryScanRepository
- baseline-interactions.js
- createPostgresScanRepository
- auth-api.ts
- observability.ts
- html/collector.ts
- packages_scanner_core_dist_application_http_v1_d_presentreadscanresultv1
- worker/src/index.ts
- index.tsx
- Deployment — audit pre-deployment provider-neutral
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
- business/index.ts
- evaluate.test.ts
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
- e2e-smoke.test.ts
- loop.test.ts
- fonts/README.md
- apps_web_src_app_neo_preview_preview_module
- packages_ui_dist_index_phasechips
- packages_ui_dist_index_progresstrack
- shared/src/env.test.ts
- ticker-band.tsx
- auth-api-v1.ts
- check-entry.test.ts
- html/collector.test.ts
- src/evaluate.ts
- native.ts
- auth-postgres.test.ts
- Autenticazione senza password e sessioni
- evaluateScanEvidence
- preview-fixture.ts
- evidence-index.test.ts
- market-selector.tsx
- policy.ts
- clientScopeHash
- 1. Topologia risultante
- Flusso completo: dalla scansione anonima al report a pagamento

## God Nodes (most connected - your core abstractions)

1. `parseHtmlDocument()` - 61 edges
2. `stableCompare()` - 27 edges
3. `evaluateCatalog()` - 26 edges
4. `renderReportPdf()` - 25 edges
5. `SecureHttpUrl` - 24 edges
6. `createPostgresScanRepository()` - 23 edges
7. `SecureTransportError` - 23 edges
8. `ScanRepository` - 22 edges
9. `buildSiteEvidenceIndex()` - 22 edges
10. `sha256()` - 22 edges

## Surprising Connections (you probably didn't know these)

- `Ciclo di vita asincrono offline` --references--> `createMemoryScanRepository()` [INFERRED]
  README.md → packages/database/src/memory.ts
- `1.3 PostgreSQL` --references--> `createPostgresPool()` [INFERRED]
  docs/deployment.md → packages/database/src/postgres-pool.ts
- `Classificazione e log` --references--> `unavailable()` [INFERRED]
  docs/authentication.md → packages/rules/src/technical.ts
- `15. Disservizio del fornitore email` --references--> `unavailable()` [INFERRED]
  docs/runbook.md → packages/rules/src/technical.ts
- `4. Verifica di `/api/health/live`e`/api/health/ready`` --references--> `unavailable()` [INFERRED]
  docs/runbook.md → packages/rules/src/technical.ts

## Import Cycles

- None detected.

## Communities (177 total, 36 thin omitted)

### Community 0 - "scan-page-client.tsx"

Cohesion: 0.07
Nodes (53): ScanPage(), AuthSessionResult, CallOptions, claimScan(), ClaimScanResult, isAbortError(), positiveSeconds(), postJson() (+45 more)

### Community 1 - "integration/retention.test.ts"

Cohesion: 0.17
Nodes (12): base, completedOwnedScan(), completeOld(), failOld(), hoursAgo(), owningAccount(), repository, sandbox (+4 more)

### Community 2 - "preflight.ts"

Cohesion: 0.12
Nodes (24): Migration, area(), AUTH_OPTIONAL_KEYS, checkMigrationExpectations(), checkPublications(), examplesMode, rootDir, envString() (+16 more)

### Community 3 - "packages_shared_dist_index"

Cohesion: 0.10
Nodes (34): Applicabilità, tempo e verifiche manuali, groupCountries(), JURISDICTION_GROUPS, JURISDICTION_REGISTRY_VERSION, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, ruleCatalog (+26 more)

### Community 4 - "web/package.json"

Cohesion: 0.04
Nodes (47): dependencies, better-auth, next, pdfkit, react, react-dom, @site-compliance/database, @site-compliance/scanner-core (+39 more)

### Community 5 - "site-compliance-scanner"

Cohesion: 0.13
Nodes (14): Application layer e job, Buona condotta del crawler, Collector HTML statico, Comandi dalla root, Convenzioni, graphify, Health, readiness e osservabilità, Istruzioni locali dell'ambiente corrente (+6 more)

### Community 6 - "package.json"

Cohesion: 0.04
Nodes (47): devDependencies, eslint, eslint-config-next, prettier, turbo, @types/node, typescript, typescript-eslint (+39 more)

### Community 7 - "domain.ts"

Cohesion: 0.05
Nodes (42): Fatti, valutazioni e correzioni, ApplicabilityDecision, applicabilityDecisionSchema, catalogMetadata, CatalogRule, catalogRuleSchema, complianceRuleSchema, ConfidenceLevel (+34 more)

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
Nodes (22): dependencies, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, devDependencies, tsx, @site-compliance/database, @site-compliance/scanner-core (+14 more)

### Community 13 - "origin-lease.test.ts"

Cohesion: 0.11
Nodes (24): Coordinamento distribuito per origine, Coordinamento distribuito per origine, originOptions, sandbox, sandbox, row(), driver, originKeySha256() (+16 more)

### Community 14 - "document-corpus.test.ts"

Cohesion: 0.16
Nodes (12): Corpus offline documentale, category(), applicableEu, collectedPrivacy, CORPUS_ORIGIN, CORPUS_TIME, DocumentaryScenario, documentCorpus (+4 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "business/business.test.ts"

Cohesion: 0.11
Nodes (22): home(), notice(), parse(), scenario(), evaluatedJob(), matrix, parseEvidence(), queuedJob() (+14 more)

### Community 18 - "contact-form/contact-form.test.ts"

Cohesion: 0.20
Nodes (18): accesso(), ambiguousComplete(), combined(), contatti(), evaluate(), evaluatedJob(), getForm(), home() (+10 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.08
Nodes (25): import, types, import, types, import, types, dependencies, @site-compliance/shared (+17 more)

### Community 21 - "auth-api.test.ts"

Cohesion: 0.09
Nodes (23): AuthApiHandlers, authRequest(), AuthRequestInit, bodyOf(), CLIENT_TOKEN, cookieHeaderOf(), expectProblem(), Harness (+15 more)

### Community 22 - "zod"

Cohesion: 0.09
Nodes (21): import, types, dependencies, ipaddr.js, zod, exports, ./auth-api-v1, ./scan-api-v1 (+13 more)

### Community 23 - "document-evaluation.ts"

Cohesion: 0.31
Nodes (13): documentaryDefinition(), documentaryDefinition(), documentaryDefinition(), completePage(), coverage(), decision(), evaluateFormPrivacy(), evaluatePrivacyDiscovery() (+5 more)

### Community 24 - "compilerOptions"

Cohesion: 0.14
Nodes (13): compilerOptions, incremental, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 25 - "scanner-core/src/index.ts"

Cohesion: 0.13
Nodes (15): Flusso futuro e stato attuale, Pool PostgreSQL condiviso del web, Smoke test end-to-end locale, packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule (+7 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.13
Nodes (17): countryCodeSchema, auth, authOriginList, base, database, databaseSsl, databaseUrl, isPlainEmailAddress() (+9 more)

### Community 27 - "catalog.ts"

Cohesion: 0.24
Nodes (14): RuleDefinition, RuleEvaluator, decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls, Facts (+6 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (11): Autenticazione senza password, Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner (+3 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.11
Nodes (30): mapCreateScanRequestV1(), mapScanApplicationErrorV1(), mapScanDependencyUnavailableV1(), mapScanPayloadTooLargeV1(), Operation, presentCreateScanResultV1(), presentReadReportResultV1(), presentReadScanStatusResultV1() (+22 more)

### Community 30 - "transport/index.ts"

Cohesion: 0.13
Nodes (9): createOriginPacer(), OriginPacer, OriginPacerOptions, createSecureHttpTransport(), nativeIo, MemorySocket, mocks, sockets (+1 more)

### Community 31 - "parser.ts"

Cohesion: 0.08
Nodes (49): adjacent(), ancestor(), ancestorIn(), attr(), BusinessCategory, BusinessCounter, CHECKBOX_ROLES, collectConsent() (+41 more)

### Community 32 - "scan-api-v1.ts"

Cohesion: 0.06
Nodes (41): ENTITLEMENT_PRODUCT_CODE, FULL_REPORT_PRODUCT, FullReportProduct, FullReportProductCode, fullReportProductCodeSchema, PRODUCT_CURRENCY, PRODUCT_PRICE_DISPLAY, PRODUCT_PRICE_MINOR_UNITS (+33 more)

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

Cohesion: 0.05
Nodes (74): FONT_CODE_POINT_RANGES, APPLICABILITY_REASON_LABELS, APPLICABILITY_STATUS_LABELS, ATTENTION, COUNT_LABELS, DATE_FORMAT, DATE_TIME_FORMAT, MANUAL (+66 more)

### Community 42 - "Ambito del prodotto"

Cohesion: 0.11
Nodes (18): Ambito del prodotto, Ciclo di vita asincrono locale, Cosa è visibile gratuitamente, Criteri per la prossima fase, Escluso, Incluso nella base attuale, Input e risultati previsti, Limiti dichiarati di questo incremento (+10 more)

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

### Community 48 - "Architettura"

Cohesion: 0.17
Nodes (12): Architettura, Catalogo 1.2.0 e baseline di consenso statica, Catalogo 1.3.0 e baseline aziendale statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, HTML statico: quarto incremento, Integrazione documentale 1.1.0 (+4 more)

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

Cohesion: 0.12
Nodes (13): node_modules_pnpm_esbuild_0_28_2_node_modules_esbuild_lib_main, node_modules_pnpm_esbuild_0_28_2_node_modules_esbuild_lib_main_build, bundle, css, data, home, output, report (+5 more)

### Community 63 - "one-shot.ts"

Cohesion: 0.09
Nodes (36): assertOneShotGuards(), createAllowlistRestrictedTransport(), dryRunOneShot(), end(), loadOneShotAllowlist(), normalizeOneShotHostname(), ONE_SHOT_CATALOG_VERSION, ONE_SHOT_LIMITS (+28 more)

### Community 64 - "html/business.ts"

Cohesion: 0.09
Nodes (38): sorted(), sorted(), BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation (+30 more)

### Community 65 - "consent-evaluation.ts"

Cohesion: 0.23
Nodes (15): consentDefinition(), evaluateConsentCatalog(), completePage(), Consent, ConsentCoverage, containerActions(), coverage(), decision() (+7 more)

### Community 66 - "Layout & Structure"

Cohesion: 0.08
Nodes (23): Authentic content mapping — the ONLY deviations from original spec, Authority and scope, Browser Mockup Dashboard, Feature Grid, Final CTA & Footer, Hero Section, How It Works, Layout & Structure (+15 more)

### Community 67 - "report-preview.ts"

Cohesion: 0.09
Nodes (28): EvaluationRun, evaluationSummarySchema, ScanReport, versionSchema, AUDIT_DISCLAIMER, DEFAULT_SCAN_USER_AGENT, PRODUCT_NAME, SCANNER_VERSION (+20 more)

### Community 68 - "consent-evidence.ts"

Cohesion: 0.05
Nodes (42): CONSENT_COLLECTION_LIMITS, ConsentAction, consentActionElementSchema, consentActionSchema, ConsentCandidateSource, consentCandidateSourceSchema, consentCollectionEvidenceSchema, consentContainerElementSchema (+34 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.10
Nodes (23): Account provider-neutral e proprietà delle scansioni, Prodotto commerciale, preview gratuita ed entitlement del report, readFirst(), Preview gratuita ed entitlement del report, Matrice di autorizzazione delle superfici, Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine implementato (+15 more)

### Community 70 - "report-pdf.test.ts"

Cohesion: 0.13
Nodes (11): terminal, absent, job, owner, resource, token, track(), ref_node_os (+3 more)

### Community 71 - "summary.test.ts"

Cohesion: 0.10
Nodes (26): jurisdictionLabel(), COVERAGE_LABELS, formatDate(), OUTCOME_ORDER, ScanPreview(), CONFIDENCE_LABELS, FindingView, OUTCOME_LABELS (+18 more)

### Community 72 - "entitlement.ts"

Cohesion: 0.07
Nodes (37): Preview, proprietà ed entitlement, entitlementExternalReferenceSchema, EntitlementGrant, EntitlementGrantResult, entitlementGrantResultSchema, entitlementGrantSchema, entitlementIdSchema, entitlementProductCodeSchema (+29 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.20
Nodes (10): Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Modello di conformità, Preview gratuita e stato commerciale, Pubblicazioni e replay, Selezione documentale multipagina (+2 more)

### Community 74 - "contact-form-corpus.test.ts"

Cohesion: 0.23
Nodes (11): dataOf(), observed(), anonymousChoice, CONTACT_FORM_CORPUS_ORIGIN, CONTACT_FORM_CORPUS_TIME, CONTACT_FORM_PRIVATE_MARKERS, contactFormCorpus, ContactFormScenario (+3 more)

### Community 75 - "scan-lifecycle.ts"

Cohesion: 0.13
Nodes (18): canonicalScanRequestSchema, compare(), deriveScanTerminalStatus(), idempotencyKeySchema, managedScanJobSchema, messages, PublicScanError, PublicScanErrorCode (+10 more)

### Community 76 - "html/index.ts"

Cohesion: 0.09
Nodes (33): DocumentCandidateMatch, CONSENT_HINT_ELEMENTS, ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES, CONTACT_FORM_VOCABULARY, ContactCheckboxObservation (+25 more)

### Community 77 - "unlock-funnel.test.tsx"

Cohesion: 0.07
Nodes (31): api(), REPORT_ONLY, running, status(), Stub, terminal, widths, Answer (+23 more)

### Community 78 - "scan-api.ts"

Cohesion: 0.05
Nodes (41): download, GET(), runtime, forbiddenFragments, OWNER_TOKEN, ownerScope, platform(), resource (+33 more)

### Community 79 - "daemon.ts"

Cohesion: 0.13
Nodes (19): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), abortableSleep(), backoff(), OwnershipLostError (+11 more)

### Community 80 - "resend-email-sender.test.ts"

Cohesion: 0.08
Nodes (24): createConfiguredEmailSender(), message, NOW, AuthenticationEmail, AuthenticationEmailError, createUnavailableEmailSender(), AUTH_EMAIL_SUBJECT, AuthenticationEmailContent (+16 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.18
Nodes (18): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_TOKENS, consentActionForLabel() (+10 more)

### Community 82 - "account.ts"

Cohesion: 0.17
Nodes (15): AccountId, accountIdSchema, AccountLookup, accountLookupSchema, AccountResolution, accountResolutionSchema, AuthProvider, authProviderSchema (+7 more)

### Community 83 - "contact-form/index.ts"

Cohesion: 0.12
Nodes (17): Flusso additivo dei moduli di contatto, buildContactFormEvidenceIndex(), classificationCategory, collectedPages(), Draft, draftOf(), FormDetail, packages_shared_dist_index_contact_form_index_priority (+9 more)

### Community 84 - "composition.ts"

Cohesion: 0.07
Nodes (34): Bucket, CodeThrottle, CodeThrottleDecision, CodeThrottleLimits, createMemoryCodeThrottle(), limits, originLimits, AUTH_BASE_PATH (+26 more)

### Community 85 - "business-evaluation.ts"

Cohesion: 0.20
Nodes (18): evaluateBusinessCatalog(), Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability() (+10 more)

### Community 86 - "compose.ts"

Cohesion: 0.07
Nodes (25): GET(), check, GET(), handlers, handlers, runtime, handlers, runtime (+17 more)

### Community 87 - "scan-flow.test.tsx"

Cohesion: 0.10
Nodes (22): HomePage(), onSubmit(), isAbortError(), ReadReportResult, submitScan(), SubmitScanInput, SubmitScanResult, input (+14 more)

### Community 88 - "robots.ts"

Cohesion: 0.09
Nodes (27): RFC-3986, compilePattern(), decodePercentOctetsForRobots(), PATH_ALPHABET, PATTERN_ALPHABET, PatternCase, patternCases(), patternStrings() (+19 more)

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.15
Nodes (12): evaluatedJob(), markets, matrix, queuedJob(), context, CONSENT_CORPUS_ORIGIN, CONSENT_CORPUS_TIME, CONSENT_PRIVATE_MARKERS (+4 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.20
Nodes (19): evaluateContactFormCatalog(), completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability() (+11 more)

### Community 91 - "crawler-etiquette.test.ts"

Cohesion: 0.12
Nodes (12): Scansione one-shot controllata, Scansione one-shot controllata, job, robotsOpts, StreamingRoute, ROBOTS_LIMITS, DEFAULT_SCAN_LIMITS, DnsResolver (+4 more)

### Community 92 - "src/business.test.ts"

Cohesion: 0.09
Nodes (26): BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, businessIndex, index, input(), job(), CONSENT_CATALOG_VERSION, CONSENT_SOURCE_REVIEW_DATE (+18 more)

### Community 93 - "Runbook operativo"

Cohesion: 0.12
Nodes (16): 10. Backup e ripristino PostgreSQL (responsabilità infrastrutturale), 11. Rotazione dei segreti, 12. Incidente SSRF/egress, 13. Disabilitazione immediata di API o worker (gate esistenti), 14. Smoke test produttivo controllato, 15. Disservizio del fornitore email, 1. Prima pubblicazione, 2. Applicazione delle migrazioni (+8 more)

### Community 94 - "production-surface.test.ts"

Cohesion: 0.10
Nodes (19): authClient, authDialog, checkout, checkoutCapability, commercial, fontsDir, funnel, globals (+11 more)

### Community 95 - "postgres.ts"

Cohesion: 0.06
Nodes (51): AnonymousScanClaim, CreateJobResult, JobMutationResult, ScanClaim, OriginLeaseRecord, StoredEntitlement, BOUNDS, DEFAULT_SCAN_QUOTA_LIMITS (+43 more)

### Community 96 - "checkout.ts"

Cohesion: 0.25
Nodes (9): Stato commerciale dopo lo sblocco: pre-checkout e capability di pagamento, CHECKOUT_PROVIDER_REGISTRY, CHECKOUT_SCHEMA_VERSION, CheckoutCapability, checkoutCapabilitySchema, CheckoutProvider, checkoutProviderSchema, NO_CHECKOUT_CAPABILITY (+1 more)

### Community 97 - "app/page.tsx"

Cohesion: 0.06
Nodes (35): config, apps_web_src_app_globals, cabinetGrotesk, metadata, satoshi, CONTROLS, Flow, PHASE_ORDER (+27 more)

### Community 98 - "renderReportPdf"

Cohesion: 0.32
Nodes (19): renderReportPdf(), applicabilityReason(), applicabilityStatus(), block(), blockHeight(), countsGrid(), cover(), drawBlock() (+11 more)

### Community 99 - "ref_vitest"

Cohesion: 0.11
Nodes (16): env, importGate(), databaseEnv, databaseEnv, env, deletableJob(), entitlementProtection(), parseScanRetentionConfig() (+8 more)

### Community 100 - "ScanRepository"

Cohesion: 0.10
Nodes (11): Account e proprietà delle scansioni, Driver e configurazione, Idempotenza e acquisizione, Lease, ownership e crash, Persistenza PostgreSQL dei job, Produzione futura, Retention e cancellazione automatica, Revisione statica del 20 settembre 2026 (+3 more)

### Community 101 - "evidence-index.ts"

Cohesion: 0.16
Nodes (16): packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, evaluateConsentScanEvidence(), buildSiteEvidenceIndex() (+8 more)

### Community 102 - "src/contact-form.ts"

Cohesion: 0.17
Nodes (27): businessRuleMetadata, businessSources(), defineCatalog(), technicalCatalog, consentRuleMetadata, consentSources(), CONTACT_FORM_SOURCE_REVIEW_DATE, contactFormRuleMetadata (+19 more)

### Community 103 - "ref_node_fs"

Cohesion: 0.10
Nodes (24): account(), InsertedEntitlement, ownedScan(), repository, sandbox, scopeOf(), sandbox, RepositoryUnavailableError (+16 more)

### Community 106 - "application.test.ts"

Cohesion: 0.12
Nodes (17): packages_database_dist_index_repositoryunavailableerror, account, accountSetup(), anonymous, executor, identity, otherAccount, otherAnonymous (+9 more)

### Community 107 - "compose.test.ts"

Cohesion: 0.17
Nodes (16): postgresPoolMock, env, logger, runPostgresOnce(), mocks, createOfflineFixtureExecutor(), runLocalQueueFixture(), packages_database_dist_index (+8 more)

### Community 108 - "createMemoryScanRepository"

Cohesion: 0.18
Nodes (8): createMemoryScanRepository(), finalize(), mutate(), originOwned(), owned(), parseOriginLeaseOptions(), requireOriginHash(), build()

### Community 109 - "baseline-interactions.js"

Cohesion: 0.13
Nodes (19): clear, countryInput, esc(), form, marketButton, notices, phaseKeys, phases (+11 more)

### Community 110 - "createPostgresScanRepository"

Cohesion: 0.26
Nodes (16): build(), createPostgresScanRepository(), finalize(), mutate(), owned(), read(), DatabaseOperationError, decodeEntitlementRow() (+8 more)

### Community 111 - "auth-api.ts"

Cohesion: 0.06
Nodes (33): handlers, runtime, handlers, runtime, handlers, runtime, AuthJson, authResponse() (+25 more)

### Community 112 - "observability.ts"

Cohesion: 0.14
Nodes (14): attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields, phaseSchema (+6 more)

### Community 113 - "html/collector.ts"

Cohesion: 0.13
Nodes (16): HtmlCollectorDependencies, limitations, DiscoveredPage, ParsedHtmlPage, FetchRobotsDependencies, RobotsPolicy, EvidenceCollector, ScanLimits (+8 more)

### Community 115 - "worker/src/index.ts"

Cohesion: 0.14
Nodes (14): createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions, WorkerHealthServerResult (+6 more)

### Community 116 - "index.tsx"

Cohesion: 0.06
Nodes (23): Confini e dipendenze, Accessibilità e confini, Direzione grafica dell'interfaccia, Perché uno stile globale e non un CSS Module, Responsive, Tipografia, Token, Alert() (+15 more)

### Community 117 - "Deployment — audit pre-deployment provider-neutral"

Cohesion: 0.20
Nodes (9): 2. Ordine corretto di migrazione e avvio, 3. Porte e probe, 4. Deploy, restart, crash e rollback, 5. Cosa non deve mai essere esposto pubblicamente, 6. Garantito dal codice vs responsabilità dell'infrastruttura, 7. Matrice delle variabili d'ambiente, 8. Preflight, 9. Checklist dei blocker (+1 more)

### Community 118 - "contracts.ts"

Cohesion: 0.09
Nodes (24): execute(), CappedRobotsRequest, ConnectionMetadata, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS, SecureHttpDocument, SecureHttpProgress (+16 more)

### Community 119 - "polling.ts"

Cohesion: 0.36
Nodes (8): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast, WatchOutcome, watchScan()

### Community 138 - "Extractable reusable UI patterns"

Cohesion: 0.14
Nodes (13): Alert, AuditDisclosure, Button, ExpandableDetail, Extractable reusable UI patterns, Field, FilterPills, KpiBlock (+5 more)

### Community 139 - "business/index.ts"

Cohesion: 0.15
Nodes (15): evaluateBusinessScanEvidence(), buildBusinessEvidenceIndex(), categoryOf(), collectedPages(), Draft, draftOf(), outcomeOf(), packages_shared_dist_index_business_index_priority (+7 more)

### Community 140 - "evaluate.test.ts"

Cohesion: 0.24
Nodes (9): report(), evaluatedJob, evaluateLocalFixture(), buildOfflineFixtureReport(), OfflineFixtureReportConfig, collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), packages_scanner_core_dist_index (+1 more)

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

### Community 153 - "e2e-smoke.test.ts"

Cohesion: 0.18
Nodes (11): cleanup(), hasTestDatabase, nodeBodyToWeb(), pipeWebBody(), startHttpServer(), TerminalResource, waitForExit(), workerIndex (+3 more)

### Community 154 - "loop.test.ts"

Cohesion: 0.19
Nodes (10): evaluateCollectedEvidence(), execute(), Harness, makeLogger(), makeSleep(), reportFor(), startLoop(), createOneShotExecutor() (+2 more)

### Community 159 - "shared/src/env.test.ts"

Cohesion: 0.26
Nodes (11): 1.1 Web — Next.js (App Router), parseAuthEnv(), parseDatabaseEnv(), parseEnv(), parseOneShotEnv(), parsePostgresEnv(), parseRetentionEnv(), parseTestDatabaseEnv() (+3 more)

### Community 160 - "ticker-band.tsx"

Cohesion: 0.19
Nodes (14): advanceTickerOffset(), reducedMotionServerSnapshot(), reducedMotionSnapshot(), subscribeReducedMotion(), frames, Ticker(), REDUCED_MOTION_QUERY, TICKER_MIN_ITEMS (+6 more)

### Community 161 - "auth-api-v1.ts"

Cohesion: 0.08
Nodes (23): AUTH_API_VERSION, AUTH_CODE_PATTERN, AUTH_EMAIL_MAX_LENGTH, authCodeRequestResponseV1Schema, AuthCodeRequestV1, authCodeRequestV1Schema, AuthCodeVerifyRequestV1, authCodeVerifyRequestV1Schema (+15 more)

### Community 162 - "check-entry.test.ts"

Cohesion: 0.12
Nodes (17): childEnv(), DAEMON_ENV, ENTRY, ENTRY_ARG, FixtureReport, importGraph(), require, ROOT_DIR (+9 more)

### Community 163 - "html/collector.test.ts"

Cohesion: 0.13
Nodes (15): Evidenze statiche per Cookie Policy e consenso, createStaticHtmlCollector(), harness(), job, collectOfflinePages(), emptyPageData(), makeHtmlEvidence(), navigationExclusion() (+7 more)

### Community 164 - "src/evaluate.ts"

Cohesion: 0.11
Nodes (18): historicalCatalog, ScanExecutorOptions, packages_scanner_core_dist_application_index_d_scanexecutor, packages_scanner_core_dist_business_index_d, packages_scanner_core_dist_business_index_d_evaluatebusinessscanevidence, packages_scanner_core_dist_consent_index_d, packages_scanner_core_dist_consent_index_d_evaluateconsentscanevidence, packages_scanner_core_dist_contact_form_index_d (+10 more)

### Community 165 - "native.ts"

Cohesion: 0.23
Nodes (14): SecureTransportError, assertRemoteAddress(), checkAborted(), normalizedIp(), withDeadline(), singleHeader(), connect(), noDataAsEmpty() (+6 more)

### Community 166 - "auth-postgres.test.ts"

Cohesion: 0.19
Nodes (14): CLIENT_TOKEN, countRows(), get(), hasTestDatabase, poolOrThrow(), post(), readStatus(), requestCode() (+6 more)

### Community 167 - "Autenticazione senza password e sessioni"

Cohesion: 0.10
Nodes (21): DELETE(), Pool, Architettura dell'identità, Attivazione, in ordine (non eseguita in questo incremento), Autenticazione senza password e sessioni, Ciclo di vita di codice, sessione e logout, Classificazione e log, Configurazione (+13 more)

### Community 168 - "evaluateScanEvidence"

Cohesion: 0.22
Nodes (9): MVP deterministico senza AI, job(), outcome(), run(), check(), collect(), report(), request (+1 more)

### Community 169 - "preview-fixture.ts"

Cohesion: 0.20
Nodes (10): PreviewPage(), PreviewReportClient(), report(), buildPreviewResource(), JURISDICTIONS, LIMITATIONS, Region, Row (+2 more)

### Community 170 - "evidence-index.test.ts"

Cohesion: 0.71
Nodes (6): collected(), home(), link(), page(), record(), transport()

### Community 171 - "market-selector.tsx"

Cohesion: 0.35
Nodes (5): SUPPORTED_COUNTRIES, filterMarketCountries(), MarketSelector(), MarketSelectorProps, toggleMarketCode()

### Community 172 - "policy.ts"

Cohesion: 0.29
Nodes (10): candidateForLink(), CandidateLabel, link(), CANDIDATE_PRIORITY, candidateFor(), DOCUMENT_INDICATORS, normalizeWords(), safeFieldName() (+2 more)

### Community 173 - "clientScopeHash"

Cohesion: 0.29
Nodes (8): Quote distribuite sulla creazione, clientScopeHash(), Account provider-neutral e proprietà delle scansioni, Application layer asincrono, Autenticazione senza password, Semantica terminale e copertura tecnica, Quote di creazione distribuite, Rate limiting della creazione scansioni

### Community 174 - "1. Topologia risultante"

Cohesion: 0.40
Nodes (5): 1.2 Worker — processo Node persistente, 1.3 PostgreSQL, 1.4 Comandi di manutenzione, 1.5 Strumenti locali (mai in produzione), 1. Topologia risultante

### Community 175 - "Flusso completo: dalla scansione anonima al report a pagamento"

Cohesion: 0.40
Nodes (4): Flusso completo: dalla scansione anonima al report a pagamento, La pagina terminale: gerarchia, area bloccata e macchina a stati, Pagina scansione, PDF e prompt, ScanResourceV1

## Knowledge Gaps

- **1220 isolated node(s):** `form`, `statusArea`, `reportArea`, `urlInput`, `countryInput` (+1215 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1606 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **36 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `parse5` connect `scanner-core/package.json` to `parser.ts`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **Why does `unavailable()` connect `catalog.ts` to `application.test.ts`, `http-v1.ts`, `Runbook operativo`, `Autenticazione senza password e sessioni`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Why does `typescript` connect `src/business.test.ts` to `package.json`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **What connects `form`, `statusArea`, `reportArea` to the rest of the system?**
  _1220 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `scan-page-client.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.06994535519125683 - nodes in this community are weakly interconnected._
- **Should `preflight.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12183908045977011 - nodes in this community are weakly interconnected._
- **Should `packages_shared_dist_index` be split into smaller, more focused modules?**
  _Cohesion score 0.09871794871794871 - nodes in this community are weakly interconnected._
