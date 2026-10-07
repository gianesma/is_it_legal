# Graph Report - progetto (2026-10-07)

## Corpus Check

- 389 files · ~345,386 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 17 file(s) not represented in the graph (top: (none) 5, .woff2 4, .example 3)

## Summary

- 3688 nodes · 7656 edges · 192 communities (147 shown, 45 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 295 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `f270ff11`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- funnel.ts
- payment.spec.ts
- ref_vitest
- src/engine.test.ts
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
- checkout-flow.test.tsx
- compilerOptions
- tasks
- business/index.ts
- contact-form/contact-form.test.ts
- ui/package.json
- rules/package.json
- auth-api.test.ts
- zod
- checkout-overlay.ts
- compilerOptions
- scanner-core/src/index.ts
- shared/src/env.ts
- catalog.ts
- site-compliance-scanner
- http-v1.ts
- entitlement-access.test.ts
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
- csp.ts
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
- ref_node_path
- summary.test.ts
- entitlement.ts
- Modello di conformità
- paddle.ts
- scan-lifecycle.ts
- html/contact-form.ts
- unlock-funnel.test.tsx
- scan-api.ts
- daemon.ts
- resend-email-sender.test.ts
- html/consent.ts
- account.ts
- worker/src/index.ts
- composition.ts
- business-evaluation.ts
- scan-api/compose.ts
- app/page.tsx
- html/index.ts
- packages_shared_dist_index
- contact-form-evaluation.ts
- html/collector.test.ts
- src/contact-form.ts
- Runbook operativo
- production-surface.test.ts
- postgres.ts
- checkout.ts
- fixture-report.ts
- renderReportPdf
- retention.ts
- ScanRepository
- paddle-client.ts
- report-pdf.test.ts
- migrations.ts
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- application.test.ts
- checkout/log.ts
- createMemoryScanRepository
- baseline-interactions.js
- createPostgresScanRepository
- auth-api.ts
- observability.ts
- consent-corpus.test.ts
- packages_scanner_core_dist_application_http_v1_d_presentreadscanresultv1
- scan-page-client.tsx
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
- checkout-client.ts
- paddle-webhook.ts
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
- value
- loop.test.ts
- fonts/README.md
- apps_web_src_app_neo_preview_preview_module
- packages_ui_dist_index_phasechips
- packages_ui_dist_index_progresstrack
- checkout-api.ts
- ticker-band.tsx
- auth-api-v1.ts
- check-entry.test.ts
- packages_shared_dist_index_checkoutcompletionrequest
- src/evaluate.ts
- packages_shared_dist_index_checkoutcompletionresult
- auth-postgres.test.ts
- Autenticazione senza password e sessioni
- packages_shared_dist_index_checkoutevent
- scan-flow.test.tsx
- evidence-index.test.ts
- packages_shared_dist_index_checkoutintentmutationresult
- paddle-webhook.test.ts
- clientScopeHash
- shared/src/env.test.ts
- decideReportAccess
- packages_shared_dist_index_checkoutintentdraft
- integration/checkout.test.ts
- packages_shared_dist_index_checkoutintentopenresult
- CheckoutStore
- checkout-v1.ts
- packages_shared_dist_index_ispaddlecheckoutconfigured
- packages_shared_dist_index_scanrepository
- readiness.test.ts
- dependencies
- devDependencies
- pre-checkout.tsx
- scripts
- ticker-band.test.tsx
- Contratto HTTP scansioni v1
- MemorySocket

## God Nodes (most connected - your core abstractions)

1. `parseHtmlDocument()` - 61 edges
2. `ScanRepository` - 29 edges
3. `stableCompare()` - 27 edges
4. `evaluateCatalog()` - 26 edges
5. `status()` - 25 edges
6. `renderReportPdf()` - 25 edges
7. `createPostgresScanRepository()` - 25 edges
8. `ScanPageClient()` - 24 edges
9. `SecureHttpUrl` - 24 edges
10. `SecureTransportError` - 23 edges

## Surprising Connections (you probably didn't know these)

- `Checkout Paddle: intento, notifica verificata e concessione` --references--> `creating()` [INFERRED]
  docs/architecture.md → apps/web/src/lib/scan-ui/payment-funnel.test.ts
- `Ciclo di vita asincrono offline` --references--> `createMemoryScanRepository()` [INFERRED]
  README.md → packages/database/src/memory.ts
- `1.3 PostgreSQL` --references--> `createPostgresPool()` [INFERRED]
  docs/deployment.md → packages/database/src/postgres-pool.ts
- `Coordinamento distribuito per origine` --references--> `originKeySha256()` [INFERRED]
  AGENTS.md → packages/database/src/quotas.ts
- `Coordinamento distribuito per origine` --references--> `originKeySha256()` [INFERRED]
  docs/security.md → packages/database/src/quotas.ts

## Import Cycles

- None detected.

## Communities (192 total, 45 thin omitted)

### Community 0 - "funnel.ts"

Cohesion: 0.07
Nodes (38): config, ScanPage(), readCheckoutCapability(), PADDLE, PADDLE_BROWSER, clampCooldown(), codeStep(), emailStep() (+30 more)

### Community 1 - "payment.spec.ts"

Cohesion: 0.11
Nodes (24): fake(), FakePaddle, harness(), payButton(), preCheckout(), press(), WindowWithFake, World (+16 more)

### Community 2 - "ref_vitest"

Cohesion: 0.07
Nodes (35): databaseEnv, databaseEnv, env, logger, Migration, area(), AUTH_OPTIONAL_KEYS, checkMigrationExpectations() (+27 more)

### Community 3 - "src/engine.test.ts"

Cohesion: 0.12
Nodes (21): Applicabilità, tempo e verifiche manuali, groupCountries(), JURISDICTION_GROUPS, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, check(), definition() (+13 more)

### Community 4 - "web/package.json"

Cohesion: 0.11
Nodes (18): react, @site-compliance/database, @site-compliance/scanner-core, @site-compliance/shared, @types/react, vitest, name, private (+10 more)

### Community 5 - "site-compliance-scanner"

Cohesion: 0.12
Nodes (15): Application layer e job, Buona condotta del crawler, Collector HTML statico, Comandi dalla root, Convenzioni, Coordinamento distribuito per origine, graphify, Health, readiness e osservabilità (+7 more)

### Community 6 - "package.json"

Cohesion: 0.04
Nodes (47): devDependencies, eslint, eslint-config-next, prettier, turbo, @types/node, typescript, typescript-eslint (+39 more)

### Community 7 - "domain.ts"

Cohesion: 0.05
Nodes (41): Fatti, valutazioni e correzioni, ApplicabilityDecision, applicabilityDecisionSchema, catalogMetadata, CatalogRule, catalogRuleSchema, complianceRuleSchema, ConfidenceLevel (+33 more)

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

### Community 13 - "integration/retention.test.ts"

Cohesion: 0.09
Nodes (32): account(), InsertedEntitlement, ownedScan(), repository, sandbox, scopeOf(), originOptions, sandbox (+24 more)

### Community 14 - "checkout-flow.test.tsx"

Cohesion: 0.12
Nodes (25): Answer, AVAILABLE, button(), click(), emit(), fixture, lockedReport(), mount() (+17 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "business/index.ts"

Cohesion: 0.07
Nodes (32): packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, scenario(), evaluatedJob(), matrix, queuedJob(), evaluateBusinessScanEvidence(), buildBusinessEvidenceIndex() (+24 more)

### Community 18 - "contact-form/contact-form.test.ts"

Cohesion: 0.12
Nodes (28): accesso(), ambiguousComplete(), combined(), contatti(), evaluate(), evaluatedJob(), getForm(), home() (+20 more)

### Community 19 - "ui/package.json"

Cohesion: 0.11
Nodes (17): dependencies, devDependencies, react, @types/react, exports, files, react, @types/react (+9 more)

### Community 20 - "rules/package.json"

Cohesion: 0.08
Nodes (25): import, types, import, types, import, types, dependencies, @site-compliance/shared (+17 more)

### Community 21 - "auth-api.test.ts"

Cohesion: 0.08
Nodes (32): AuthApiHandlers, authRequest(), AuthRequestInit, bodyOf(), CLIENT_TOKEN, cookieHeaderOf(), expectProblem(), Harness (+24 more)

### Community 22 - "zod"

Cohesion: 0.08
Nodes (24): import, types, import, types, dependencies, ipaddr.js, zod, exports (+16 more)

### Community 23 - "checkout-overlay.ts"

Cohesion: 0.11
Nodes (22): CHECKOUT_SETTINGS, CheckoutInstance, CheckoutModule, CheckoutOverlay, CheckoutOverlayEvent, CheckoutOverlayOptions, CheckoutOverlayOutcome, createCheckoutOverlay() (+14 more)

### Community 24 - "compilerOptions"

Cohesion: 0.14
Nodes (13): compilerOptions, incremental, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+5 more)

### Community 25 - "scanner-core/src/index.ts"

Cohesion: 0.09
Nodes (28): Flusso futuro e stato attuale, Pool PostgreSQL condiviso del web, Smoke test end-to-end locale, packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule (+20 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.12
Nodes (25): 7.1 Paddle: ambienti, chiavi e notification destination, auth, authOriginList, base, database, databaseSsl, databaseUrl, isPaddleBrowserConfigured() (+17 more)

### Community 27 - "catalog.ts"

Cohesion: 0.19
Nodes (16): RuleDefinition, AutomaticDecision, RuleEvaluator, decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls (+8 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (11): Autenticazione senza password, Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner (+3 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.09
Nodes (35): Errori pubblici, mapCreateScanRequestV1(), mapScanApplicationErrorV1(), mapScanDependencyUnavailableV1(), mapScanPayloadTooLargeV1(), Operation, presentCreateScanResultV1(), presentReadReportResultV1() (+27 more)

### Community 30 - "entitlement-access.test.ts"

Cohesion: 0.14
Nodes (17): forbiddenFragments, OWNER_TOKEN, ownerScope, resource, STRANGER_TOKEN, SCAN_CLIENT_COOKIE_NAME, ScanApiGate, runPostgresOnce() (+9 more)

### Community 31 - "parser.ts"

Cohesion: 0.07
Nodes (62): Evidenze statiche per Cookie Policy e consenso, home(), notice(), parse(), parseEvidence(), parseEvidence(), parse(), createStaticHtmlCollector() (+54 more)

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
Nodes (66): FONT_CODE_POINT_RANGES, APPLICABILITY_REASON_LABELS, APPLICABILITY_STATUS_LABELS, ATTENTION, COUNT_LABELS, DATE_FORMAT, DATE_TIME_FORMAT, MANUAL (+58 more)

### Community 42 - "Ambito del prodotto"

Cohesion: 0.17
Nodes (12): Ambito del prodotto, Checkout lato server: intento, transazione e concessione, Checkout nel browser: dal pulsante all'entitlement, Ciclo di vita asincrono locale, Criteri per la prossima fase, Escluso, Incluso nella base attuale, Input e risultati previsti (+4 more)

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

### Community 48 - "csp.ts"

Cohesion: 0.15
Nodes (17): checkoutCspEnvironment(), connectSources(), contentSecurityPolicy(), CspOptions, frameSources(), PADDLE_CONNECT_ORIGINS, PADDLE_FRAME_ORIGINS, PADDLE_STYLE_ORIGINS (+9 more)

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
Nodes (37): assertOneShotGuards(), createAllowlistRestrictedTransport(), dryRunOneShot(), end(), loadOneShotAllowlist(), normalizeOneShotHostname(), ONE_SHOT_CATALOG_VERSION, ONE_SHOT_LIMITS (+29 more)

### Community 64 - "html/business.ts"

Cohesion: 0.07
Nodes (50): sorted(), BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation, businessIdentifierSignals() (+42 more)

### Community 65 - "consent-evaluation.ts"

Cohesion: 0.23
Nodes (14): completePage(), Consent, ConsentCoverage, containerActions(), coverage(), decision(), evaluateConsentInterfaceReview(), evaluateCookiePolicyFindability() (+6 more)

### Community 66 - "Layout & Structure"

Cohesion: 0.08
Nodes (23): Authentic content mapping — the ONLY deviations from original spec, Authority and scope, Browser Mockup Dashboard, Feature Grid, Final CTA & Footer, Hero Section, How It Works, Layout & Structure (+15 more)

### Community 67 - "report-preview.ts"

Cohesion: 0.09
Nodes (30): EvaluationRun, evaluationSummarySchema, ScanReport, scanReportSchema, summarizeEvaluations(), versionSchema, AUDIT_DISCLAIMER, DEFAULT_SCAN_USER_AGENT (+22 more)

### Community 68 - "consent-evidence.ts"

Cohesion: 0.05
Nodes (42): CONSENT_COLLECTION_LIMITS, ConsentAction, consentActionElementSchema, consentActionSchema, ConsentCandidateSource, consentCandidateSourceSchema, consentCollectionEvidenceSchema, consentContainerElementSchema (+34 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.14
Nodes (14): Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine del pagamento: chi può concedere un entitlement, Confine implementato, Confine PostgreSQL, Coordinamento distribuito per origine, DNS, pinning e TLS, Health check, readiness e osservabilità (+6 more)

### Community 70 - "ref_node_path"

Cohesion: 0.25
Nodes (6): terminal, sandboxProvider, track(), ref_node_os, ref_node_path, @playwright/test

### Community 71 - "summary.test.ts"

Cohesion: 0.09
Nodes (28): jurisdictionLabel(), COVERAGE_LABELS, formatDate(), OUTCOME_ORDER, ScanPreview(), CONFIDENCE_LABELS, FindingView, OUTCOME_LABELS (+20 more)

### Community 72 - "entitlement.ts"

Cohesion: 0.06
Nodes (40): Account provider-neutral e proprietà delle scansioni, Preview, proprietà ed entitlement, Job applicativi ed errori pubblici, entitlementExternalReferenceSchema, EntitlementGrant, EntitlementGrantResult, entitlementGrantResultSchema, entitlementGrantSchema (+32 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.25
Nodes (8): Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Modello di conformità, Preview gratuita e stato commerciale, Selezione documentale multipagina, Versionamento e riproducibilità, ComplianceRule

### Community 74 - "paddle.ts"

Cohesion: 0.08
Nodes (34): isPaddleSignatureFresh(), PADDLE_API_BASE_URLS, PADDLE_API_KEY_PREFIXES, PADDLE_API_VERSION, PADDLE_API_VERSION_HEADER, PADDLE_CAPTURED_TRANSACTION_STATUSES, PADDLE_CLIENT_TOKEN_PREFIXES, PADDLE_CUSTOM_DATA_INTENT_KEY (+26 more)

### Community 75 - "scan-lifecycle.ts"

Cohesion: 0.12
Nodes (19): canonicalScanRequestSchema, compare(), deriveScanTerminalStatus(), idempotencyKeySchema, managedScanJobSchema, messages, PublicScanError, PublicScanErrorCode (+11 more)

### Community 76 - "html/contact-form.ts"

Cohesion: 0.09
Nodes (27): ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES, CONTACT_FORM_VOCABULARY, ContactCheckboxObservation, contactCheckboxPurpose(), contactFieldCategory() (+19 more)

### Community 77 - "unlock-funnel.test.tsx"

Cohesion: 0.11
Nodes (19): Answer, button(), click(), cta(), fixture, lockedServer(), { push, missing }, REPORT_ONLY (+11 more)

### Community 78 - "scan-api.ts"

Cohesion: 0.05
Nodes (32): handlers, handlers, runtime, handlers, runtime, platform(), clientScopeHashFromHeaders(), createScanApiHandlers() (+24 more)

### Community 79 - "daemon.ts"

Cohesion: 0.13
Nodes (18): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), abortableSleep(), backoff(), OwnershipLostError (+10 more)

### Community 80 - "resend-email-sender.test.ts"

Cohesion: 0.09
Nodes (19): AuthenticationEmail, AuthenticationEmailError, AUTH_EMAIL_SUBJECT, AuthenticationEmailContent, AuthenticationEmailContentInput, escapeHtml(), isDeliverableCode(), renderAuthenticationEmail() (+11 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.17
Nodes (19): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_HINT_ELEMENTS, CONSENT_TOKENS (+11 more)

### Community 82 - "account.ts"

Cohesion: 0.17
Nodes (15): AccountId, accountIdSchema, AccountLookup, accountLookupSchema, AccountResolution, accountResolutionSchema, AuthProvider, authProviderSchema (+7 more)

### Community 83 - "worker/src/index.ts"

Cohesion: 0.14
Nodes (14): createWorkerHealthController(), LOOPBACK_HOSTS, respond(), startWorkerHealthServer(), makeController(), WorkerHealthController, WorkerHealthServerOptions, WorkerHealthServerResult (+6 more)

### Community 84 - "composition.ts"

Cohesion: 0.07
Nodes (30): Bucket, CodeThrottle, CodeThrottleDecision, CodeThrottleLimits, createMemoryCodeThrottle(), limits, originLimits, AUTH_BASE_PATH (+22 more)

### Community 85 - "business-evaluation.ts"

Cohesion: 0.22
Nodes (17): Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability(), indexEvidenceIds() (+9 more)

### Community 86 - "scan-api/compose.ts"

Cohesion: 0.09
Nodes (22): createCheckoutGate(), createCheckoutStore(), createScanReadinessCheck(), withTimeout(), createLazyAccountResolver(), createRealScanApiEntry(), createScanApiGate(), createSharedScanApiComposition() (+14 more)

### Community 87 - "app/page.tsx"

Cohesion: 0.09
Nodes (29): CONTROLS, Flow, HomePage(), onSubmit(), PHASE_ORDER, isAbortError(), readReport(), ReadReportResult (+21 more)

### Community 88 - "html/index.ts"

Cohesion: 0.07
Nodes (45): RFC-3986, HtmlCollectorDependencies, limitations, packages_scanner_core_src_html_evidence_index_sitedocumentcandidate, packages_scanner_core_src_html_evidence_index_siteevidencecategory, packages_scanner_core_src_html_evidence_index_siteevidenceindex, DiscoveredPage, HtmlPageContext (+37 more)

### Community 89 - "packages_shared_dist_index"

Cohesion: 0.07
Nodes (42): MVP deterministico senza AI, Integrazione documentale 1.1.0, Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Corpus offline documentale, Pubblicazioni e replay, packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, evaluatedJob() (+34 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.19
Nodes (19): completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability(), evaluateContactSendConfiguration() (+11 more)

### Community 91 - "html/collector.test.ts"

Cohesion: 0.09
Nodes (14): Scansione one-shot controllata, Scansione one-shot controllata, harness(), job, job, robotsOpts, StreamingRoute, DEFAULT_SCAN_LIMITS (+6 more)

### Community 92 - "src/contact-form.ts"

Cohesion: 0.08
Nodes (62): JURISDICTION_REGISTRY_VERSION, BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, businessRuleMetadata, businessSources(), consentDefinition(), documentaryDefinition(), evaluateBusinessCatalog() (+54 more)

### Community 93 - "Runbook operativo"

Cohesion: 0.11
Nodes (18): 10. Backup e ripristino PostgreSQL (responsabilità infrastrutturale), 11. Rotazione dei segreti, 12. Incidente SSRF/egress, 13. Disabilitazione immediata di API o worker (gate esistenti), 14. Smoke test produttivo controllato, 15. Disservizio del fornitore email, 16. Attivazione del checkout Paddle (checklist), 17. Tentativi di acquisto ambigui e riconciliazione manuale (+10 more)

### Community 94 - "production-surface.test.ts"

Cohesion: 0.08
Nodes (22): authClient, authDialog, checkout, checkoutCapability, checkoutClient, checkoutOverlay, checkoutV1, commercial (+14 more)

### Community 95 - "postgres.ts"

Cohesion: 0.05
Nodes (62): AnonymousScanClaim, CheckoutCompletionResult, CheckoutEvent, CheckoutIntentMutationResult, CheckoutIntentOpenResult, CreateJobResult, JobMutationResult, ScanClaim (+54 more)

### Community 96 - "checkout.ts"

Cohesion: 0.07
Nodes (28): CHECKOUT_CAPABILITY_STATUSES, CHECKOUT_INTENT_ATTEMPT_SECONDS, CHECKOUT_INTENT_ERROR_CODES, CHECKOUT_INTENT_STATUSES, CHECKOUT_PROVIDER_REGISTRY, CHECKOUT_SCHEMA_VERSION, checkoutAttemptSecondsSchema, CheckoutCapability (+20 more)

### Community 97 - "fixture-report.ts"

Cohesion: 0.32
Nodes (6): evaluateLocalFixture(), buildOfflineFixtureReport(), OfflineFixtureReportConfig, packages_scanner_core_dist_index_default_scan_limits, packages_shared_dist_index_parseworkerenv, packages_shared_dist_index_product_name

### Community 98 - "renderReportPdf"

Cohesion: 0.28
Nodes (21): pdfText(), renderReportPdf(), applicabilityReason(), applicabilityStatus(), block(), blockHeight(), countsGrid(), cover() (+13 more)

### Community 99 - "retention.ts"

Cohesion: 0.23
Nodes (10): env, deletableJob(), entitlementProtection(), parseScanRetentionConfig(), protectedByCheckout(), runScanRetention(), ScanRetentionConfig, ScanRetentionOutcome (+2 more)

### Community 100 - "ScanRepository"

Cohesion: 0.07
Nodes (19): Account e proprietà delle scansioni, Driver e configurazione, Idempotenza e acquisizione, Lease, ownership e crash, Persistenza PostgreSQL dei job, Produzione futura, Retention e cancellazione automatica, Revisione statica del 20 settembre 2026 (+11 more)

### Community 101 - "paddle-client.ts"

Cohesion: 0.11
Nodes (22): createPaddleCheckoutClient(), matchedTransactionId(), PADDLE_MAX_RESPONSE_BYTES, PADDLE_REQUEST_TIMEOUT_MS, PaddleTransport, PaddleTransportRequest, PaddleTransportResponse, readCreatedTransactionId() (+14 more)

### Community 102 - "report-pdf.test.ts"

Cohesion: 0.14
Nodes (12): download, GET(), runtime, createReportPdfHandler(), absent, job, owner, resource (+4 more)

### Community 103 - "migrations.ts"

Cohesion: 0.12
Nodes (18): sandbox, RepositoryUnavailableError, loadMigrations(), migrate(), prepareMigrations(), mapPostgresRepositoryError(), transientCodes, createPostgresPool() (+10 more)

### Community 106 - "application.test.ts"

Cohesion: 0.05
Nodes (43): Architettura, Catalogo 1.2.0 e baseline di consenso statica, Catalogo 1.3.0 e baseline aziendale statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Flusso additivo dei moduli di contatto, Motore deterministico e decisione: nessuna AI a runtime (+35 more)

### Community 107 - "checkout/log.ts"

Cohesion: 0.10
Nodes (19): handlers, runtime, handlers, runtime, CHECKOUT_INTENT_EVENT, CHECKOUT_INTENT_OUTCOMES, CHECKOUT_WEBHOOK_EVENT, CHECKOUT_WEBHOOK_OUTCOMES (+11 more)

### Community 108 - "createMemoryScanRepository"

Cohesion: 0.10
Nodes (22): createMemoryScanRepository(), decodeIntent(), finalize(), mutate(), originOwned(), owned(), resolveIntent(), parseOriginLeaseOptions() (+14 more)

### Community 109 - "baseline-interactions.js"

Cohesion: 0.13
Nodes (19): clear, countryInput, esc(), form, marketButton, notices, phaseKeys, phases (+11 more)

### Community 110 - "createPostgresScanRepository"

Cohesion: 0.23
Nodes (18): createPostgresScanRepository(), finalize(), mutate(), owned(), read(), currentOrUpdated(), DatabaseOperationError, decodeCheckoutIntentRow() (+10 more)

### Community 111 - "auth-api.ts"

Cohesion: 0.07
Nodes (28): handlers, runtime, handlers, runtime, AuthJson, authResponse(), createAuthApiHandlers(), runtimeFor() (+20 more)

### Community 112 - "observability.ts"

Cohesion: 0.14
Nodes (14): attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields, phaseSchema (+6 more)

### Community 113 - "consent-corpus.test.ts"

Cohesion: 0.23
Nodes (8): context, CONSENT_CORPUS_ORIGIN, CONSENT_CORPUS_TIME, CONSENT_PRIVATE_MARKERS, consentCorpus, ConsentScenario, empty, packages_shared_dist_index_consentevidencedata

### Community 115 - "scan-page-client.tsx"

Cohesion: 0.10
Nodes (35): AuthSessionResult, CallOptions, claimScan(), ClaimScanResult, isAbortError(), positiveSeconds(), postJson(), problemCodeOf() (+27 more)

### Community 116 - "index.tsx"

Cohesion: 0.06
Nodes (23): Confini e dipendenze, Accessibilità e confini, Direzione grafica dell'interfaccia, Perché uno stile globale e non un CSS Module, Responsive, Tipografia, Token, Alert() (+15 more)

### Community 117 - "Deployment — audit pre-deployment provider-neutral"

Cohesion: 0.22
Nodes (9): 2. Ordine corretto di migrazione e avvio, 3. Porte e probe, 4. Deploy, restart, crash e rollback, 5. Cosa non deve mai essere esposto pubblicamente, 6. Garantito dal codice vs responsabilità dell'infrastruttura, 7. Matrice delle variabili d'ambiente, 8. Preflight, 9. Checklist dei blocker (+1 more)

### Community 118 - "contracts.ts"

Cohesion: 0.06
Nodes (54): HTML statico: quarto incremento, Parser scelto e limiti, execute(), CappedRobotsRequest, createOriginPacer(), OriginPacer, OriginPacerOptions, collectorWithTransport() (+46 more)

### Community 119 - "polling.ts"

Cohesion: 0.22
Nodes (12): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, ENTITLEMENT_POLL_BUDGET_MS, ENTITLEMENT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast (+4 more)

### Community 138 - "Extractable reusable UI patterns"

Cohesion: 0.14
Nodes (13): Alert, AuditDisclosure, Button, ExpandableDetail, Extractable reusable UI patterns, Field, FilterPills, KpiBlock (+5 more)

### Community 139 - "checkout-client.ts"

Cohesion: 0.24
Nodes (7): isAbortError(), startCheckout(), StartCheckoutResult, packages_shared_dist_checkout_v1, packages_shared_dist_checkout_v1_checkout_api_version, packages_shared_dist_checkout_v1_checkoutenvironment, packages_shared_dist_checkout_v1_checkoutresponsev1schema

### Community 140 - "paddle-webhook.ts"

Cohesion: 0.11
Nodes (14): CheckoutLogSink, logCheckoutWebhook(), createPaddleWebhookHandlers(), PaddleWebhookHandlerOptions, PaddleWebhookRequest, WebhookErrorCode, packages_shared_dist_index_ispaddlesignaturefresh, packages_shared_dist_index_paddle_captured_transaction_statuses (+6 more)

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

### Community 153 - "value"

Cohesion: 0.50
Nodes (3): env, importGate(), value()

### Community 154 - "loop.test.ts"

Cohesion: 0.19
Nodes (10): evaluateCollectedEvidence(), execute(), Harness, makeLogger(), makeSleep(), reportFor(), startLoop(), createOneShotExecutor() (+2 more)

### Community 159 - "checkout-api.ts"

Cohesion: 0.08
Nodes (23): CheckoutHandlerOptions, CheckoutRequest, createCheckoutHandlers(), errorResponse(), jsonResponse(), MAX_CHECKOUT_BODY_BYTES, CONFIG, create() (+15 more)

### Community 160 - "ticker-band.tsx"

Cohesion: 0.35
Nodes (11): advanceTickerOffset(), reducedMotionServerSnapshot(), reducedMotionSnapshot(), subscribeReducedMotion(), Ticker(), TICKER_MIN_ITEMS, TICKER_SPEED_PX_PER_SECOND, tickerActionLabel() (+3 more)

### Community 161 - "auth-api-v1.ts"

Cohesion: 0.08
Nodes (23): AUTH_API_VERSION, AUTH_CODE_PATTERN, AUTH_EMAIL_MAX_LENGTH, authCodeRequestResponseV1Schema, AuthCodeRequestV1, authCodeRequestV1Schema, AuthCodeVerifyRequestV1, authCodeVerifyRequestV1Schema (+15 more)

### Community 162 - "check-entry.test.ts"

Cohesion: 0.15
Nodes (14): childEnv(), DAEMON_ENV, ENTRY, ENTRY_ARG, FixtureReport, importGraph(), require, ROOT_DIR (+6 more)

### Community 164 - "src/evaluate.ts"

Cohesion: 0.10
Nodes (24): report(), historicalCatalog, evaluatedJob, ScanExecutorOptions, collectLocalHtmlFixture(), evaluateLocalHtmlFixture(), packages_scanner_core_dist_application_index_d_scanexecutor, packages_scanner_core_dist_business_index_d (+16 more)

### Community 166 - "auth-postgres.test.ts"

Cohesion: 0.09
Nodes (26): CLIENT_TOKEN, countRows(), get(), hasTestDatabase, poolOrThrow(), post(), readStatus(), requestCode() (+18 more)

### Community 167 - "Autenticazione senza password e sessioni"

Cohesion: 0.07
Nodes (24): DELETE(), handlers, runtime, Pool, Architettura dell'identità, Attivazione, in ordine (non eseguita in questo incremento), Autenticazione senza password e sessioni, Ciclo di vita di codice, sessione e logout (+16 more)

### Community 169 - "scan-flow.test.tsx"

Cohesion: 0.10
Nodes (22): PreviewPage(), PreviewReportClient(), report(), CorrectionPrompt(), buildPreviewResource(), JURISDICTIONS, LIMITATIONS, Region (+14 more)

### Community 170 - "evidence-index.test.ts"

Cohesion: 0.57
Nodes (7): collected(), home(), link(), page(), record(), transport(), packages_shared_dist_index_htmlevidencedata

### Community 172 - "paddle-webhook.test.ts"

Cohesion: 0.13
Nodes (18): PADDLE_WEBHOOK_MAX_BYTES, CONFIG, harness(), notification(), NOW_MS, NOW_SECONDS, post(), receive() (+10 more)

### Community 173 - "clientScopeHash"

Cohesion: 0.29
Nodes (8): Quote distribuite sulla creazione, clientScopeHash(), Account provider-neutral e proprietà delle scansioni, Application layer asincrono, Checkout Paddle: intento, notifica verificata e concessione, Semantica terminale e copertura tecnica, Quote di creazione distribuite, Rate limiting della creazione scansioni

### Community 174 - "shared/src/env.test.ts"

Cohesion: 0.16
Nodes (16): 1.1 Web — Next.js (App Router), 1.2 Worker — processo Node persistente, 1.3 PostgreSQL, 1.4 Comandi di manutenzione, 1.5 Strumenti locali (mai in produzione), 1. Topologia risultante, parseAuthEnv(), parseDatabaseEnv() (+8 more)

### Community 175 - "decideReportAccess"

Cohesion: 0.18
Nodes (12): Prodotto commerciale, preview gratuita ed entitlement del report, readFirst(), Preview gratuita ed entitlement del report, Matrice di autorizzazione delle superfici, Flusso completo: dalla scansione anonima al report a pagamento, La pagina terminale: gerarchia, area bloccata e macchina a stati, Pagina scansione, PDF e prompt, Preview gratuita, entitlement e superfici complete (+4 more)

### Community 178 - "integration/checkout.test.ts"

Cohesion: 0.19
Nodes (14): Acquisto: POST /api/v1/scans/{scanId}/checkout, account(), completion(), digestOf(), draft(), eventId(), identified(), readyIntent() (+6 more)

### Community 180 - "CheckoutStore"

Cohesion: 0.12
Nodes (3): CheckoutGate, CheckoutGateDeps, CheckoutStore

### Community 181 - "checkout-v1.ts"

Cohesion: 0.13
Nodes (14): CHECKOUT_API_VERSION, CHECKOUT_ERROR_CODES, CHECKOUT_ERROR_STATUS, checkoutAlreadyUnlockedV1Schema, CheckoutEnvironment, CheckoutErrorCode, checkoutErrorCodeSchema, checkoutErrorV1Schema (+6 more)

### Community 184 - "readiness.test.ts"

Cohesion: 0.29
Nodes (5): GET(), check, GET(), healthResponse(), ScanReadinessDependencies

### Community 186 - "dependencies"

Cohesion: 0.18
Nodes (11): dependencies, better-auth, next, @paddle/paddle-js, pdfkit, react, react-dom, @site-compliance/database (+3 more)

### Community 187 - "devDependencies"

Cohesion: 0.20
Nodes (10): devDependencies, jsdom, @playwright/test, postcss, tailwindcss, @tailwindcss/postcss, @types/pdfkit, @types/react (+2 more)

### Community 188 - "pre-checkout.tsx"

Cohesion: 0.07
Nodes (28): apps_web_src_app_globals, cabinetGrotesk, metadata, satoshi, AuthDialog(), onKeyDown(), AuthDialogProps, AuthDialogState (+20 more)

### Community 189 - "scripts"

Cohesion: 0.22
Nodes (9): scripts, build, dev, start, test, test:browser, test:integration, test:smoke (+1 more)

### Community 192 - "ticker-band.test.tsx"

Cohesion: 0.25
Nodes (3): frames, REDUCED_MOTION_QUERY, react-dom

### Community 193 - "Contratto HTTP scansioni v1"

Cohesion: 0.33
Nodes (6): Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Identità anonima del client, Notifica del fornitore: POST /api/v1/webhooks/paddle, Passo successivo, Report completo: GET /api/v1/scans/{scanId}/report

## Knowledge Gaps

- **1334 isolated node(s):** `form`, `statusArea`, `reportArea`, `urlInput`, `countryInput` (+1329 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1800 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **45 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `typescript` connect `ref_vitest` to `src/contact-form.ts`, `package.json`?**
  _High betweenness centrality (0.020) - this node is a cross-community bridge._
- **Why does `zod` connect `zod` to `checkout.ts`, `auth-api-v1.ts`, `scan-api-v1.ts`, `report-preview.ts`, `consent-evidence.ts`, `domain.ts`, `business-evidence.ts`, `entitlement.ts`, `paddle.ts`, `contact-form-evidence.ts`, `scan-lifecycle.ts`, `observability.ts`, `account.ts`, `checkout-v1.ts`, `shared/src/env.ts`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._
- **Why does `react-dom` connect `ticker-band.test.tsx` to `web/package.json`, `report-view.ts`, `scan-flow.test.tsx`, `unlock-funnel.test.tsx`, `checkout-flow.test.tsx`, `pre-checkout.tsx`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **What connects `form`, `statusArea`, `reportArea` to the rest of the system?**
  _1334 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `funnel.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07439613526570048 - nodes in this community are weakly interconnected._
- **Should `payment.spec.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11397849462365592 - nodes in this community are weakly interconnected._
- **Should `ref_vitest` be split into smaller, more focused modules?**
  _Cohesion score 0.07142857142857142 - nodes in this community are weakly interconnected._
