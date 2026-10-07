# Graph Report - progetto (2026-10-07)

## Corpus Check

- 377 files · ~322,034 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 17 file(s) not represented in the graph (top: (none) 5, .woff2 4, .example 3)

## Summary

- 3537 nodes · 7323 edges · 196 communities (158 shown, 38 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 282 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness

- Built from commit: `7e39c3df`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)

- scan-page-client.tsx
- application/index.ts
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
- ref_vitest
- document-corpus.test.ts
- compilerOptions
- tasks
- business/index.ts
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
- html.ts
- Sicurezza dello scanner HTTP
- ref_node_path
- summary.test.ts
- entitlement.ts
- Modello di conformità
- paddle.ts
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
- scan-api/compose.ts
- app/page.tsx
- robots.ts
- consent/consent.test.ts
- contact-form-evaluation.ts
- crawler-etiquette.test.ts
- src/business.test.ts
- Runbook operativo
- production-surface.test.ts
- postgres.ts
- checkout.ts
- layout.tsx
- renderReportPdf
- retention.ts
- ScanRepository
- paddle-client.ts
- src/contact-form.ts
- ref_node_crypto
- CLAUDE.md
- apps_web_next_dev_types_routes_d
- application.test.ts
- checkout/log.ts
- createMemoryScanRepository
- baseline-interactions.js
- createPostgresScanRepository
- auth-api.ts
- observability.ts
- contracts.ts
- packages_scanner_core_dist_application_http_v1_d_presentreadscanresultv1
- auth-client.ts
- index.tsx
- Deployment — audit pre-deployment provider-neutral
- html/collector.test.ts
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
- auth/log.ts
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
- e2e-smoke.test.ts
- loop.test.ts
- fonts/README.md
- apps_web_src_app_neo_preview_preview_module
- packages_ui_dist_index_phasechips
- packages_ui_dist_index_progresstrack
- checkout-api.ts
- ticker-band.tsx
- auth-api-v1.ts
- check-entry.test.ts
- parseHtmlDocument
- src/evaluate.ts
- native.ts
- auth-postgres.test.ts
- Autenticazione senza password e sessioni
- evaluateScanEvidence
- scan-flow.test.tsx
- evidence-index.test.ts
- consent-evidence.ts
- paddle-webhook.test.ts
- clientScopeHash
- 1. Topologia risultante
- Prodotto commerciale, preview gratuita ed entitlement del report
- checkout-api.test.ts
- integration/checkout.test.ts
- scan-ownership.ts
- CheckoutStore
- checkout-v1.ts
- http-v1.test.ts
- robots-differential.test.ts
- readiness.test.ts
- session-account.ts
- dependencies
- devDependencies
- AuthDialogProps
- scripts
- ScanApiRequest
- store.ts
- ticker-band.test.tsx
- Contratto HTTP scansioni v1
- MemorySocket
- isPaddleApiKeyForEnvironment

## God Nodes (most connected - your core abstractions)

1. `parseHtmlDocument()` - 61 edges
2. `ScanRepository` - 29 edges
3. `stableCompare()` - 27 edges
4. `evaluateCatalog()` - 26 edges
5. `renderReportPdf()` - 25 edges
6. `createPostgresScanRepository()` - 25 edges
7. `SecureHttpUrl` - 24 edges
8. `SecureTransportError` - 23 edges
9. `buildSiteEvidenceIndex()` - 22 edges
10. `sha256()` - 22 edges

## Surprising Connections (you probably didn't know these)

- `7.1 Paddle: ambienti, chiavi e notification destination` --references--> `status()` [INFERRED]
  docs/deployment.md → apps/web/browser-tests/unlock-funnel.spec.ts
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

## Communities (196 total, 38 thin omitted)

### Community 0 - "scan-page-client.tsx"

Cohesion: 0.10
Nodes (36): checkoutEnabled(), clampCooldown(), codeStep(), emailStep(), FUNNEL_NOTICES, FunnelEvent, FunnelNotice, funnelReducer() (+28 more)

### Community 1 - "application/index.ts"

Cohesion: 0.11
Nodes (16): ApplicationResult, ScanExecutionError, ScanStatusRead, transportCodes, ValidationField, SecureTransportErrorCode, packages_shared_dist_index_canaccessscan, packages_shared_dist_index_decidereportaccess (+8 more)

### Community 2 - "preflight.ts"

Cohesion: 0.09
Nodes (30): databaseEnv, databaseEnv, Migration, area(), AUTH_OPTIONAL_KEYS, checkMigrationExpectations(), CHECKOUT_OPTIONAL_KEYS, checkPublications() (+22 more)

### Community 3 - "packages_shared_dist_index"

Cohesion: 0.10
Nodes (34): Applicabilità, tempo e verifiche manuali, groupCountries(), JURISDICTION_GROUPS, JURISDICTION_REGISTRY_VERSION, jurisdictionWarnings(), resolveApplicability(), SUPPORTED_COUNTRIES, ruleCatalog (+26 more)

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

### Community 13 - "ref_vitest"

Cohesion: 0.11
Nodes (25): originOptions, sandbox, sandbox, submissionFingerprint(), row(), driver, DEFAULT_SCAN_QUOTA_LIMITS, originKeySha256() (+17 more)

### Community 14 - "document-corpus.test.ts"

Cohesion: 0.14
Nodes (14): Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica, Corpus offline documentale, Pubblicazioni e replay, category(), applicableEu, collectedPrivacy, CORPUS_ORIGIN, CORPUS_TIME (+6 more)

### Community 15 - "compilerOptions"

Cohesion: 0.11
Nodes (18): compilerOptions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, lib, module, moduleResolution, noFallthroughCasesInSwitch (+10 more)

### Community 16 - "tasks"

Cohesion: 0.11
Nodes (18): dependsOn, env, outputs, passThroughEnv, cache, dependsOn, persistent, globalDependencies (+10 more)

### Community 17 - "business/index.ts"

Cohesion: 0.07
Nodes (32): home(), scenario(), evaluatedJob(), matrix, queuedJob(), evaluateBusinessScanEvidence(), buildBusinessEvidenceIndex(), categoryOf() (+24 more)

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
Nodes (25): handlers, runtime, handlers, runtime, createAuthApiHandlers(), authRequest(), AuthRequestInit, bodyOf() (+17 more)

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
Nodes (16): Flusso futuro e stato attuale, Pool PostgreSQL condiviso del web, Smoke test end-to-end locale, packages_rules_dist_documents, packages_rules_dist_documents_evaluatedocumentcatalog, packages_rules_dist_index, packages_rules_dist_index_evaluatecatalog, packages_rules_dist_index_evaluaterule (+8 more)

### Community 26 - "shared/src/env.ts"

Cohesion: 0.10
Nodes (29): 1.1 Web — Next.js (App Router), countryCodeSchema, auth, authOriginList, base, database, databaseSsl, databaseUrl (+21 more)

### Community 27 - "catalog.ts"

Cohesion: 0.24
Nodes (14): RuleDefinition, RuleEvaluator, decision(), evaluateDowngrade(), evaluateFinalHttps, evaluateHsts, evaluateTls, Facts (+6 more)

### Community 28 - "site-compliance-scanner"

Cohesion: 0.18
Nodes (11): Autenticazione senza password, Ciclo di vita asincrono offline, Collector HTML statico, Comandi, Organizzazione, Persistenza PostgreSQL, Setup locale, site-compliance-scanner (+3 more)

### Community 29 - "http-v1.ts"

Cohesion: 0.10
Nodes (21): mapScanPayloadTooLargeV1(), Operation, presentReportLockedV1(), presentScanStatusV1(), publicCodes, scanCommonV1(), packages_shared_dist_index_publicscanerrorschema, packages_shared_dist_scan_api_v1_createscanbodyv1schema (+13 more)

### Community 30 - "transport/index.ts"

Cohesion: 0.14
Nodes (13): HtmlCollectorDependencies, createOriginPacer(), OriginPacer, OriginPacerOptions, ScanLimits, SecureHttpTransport, TransportOptions, createSecureHttpTransport() (+5 more)

### Community 31 - "parser.ts"

Cohesion: 0.08
Nodes (40): ancestorIn(), attr(), BusinessCategory, BusinessCounter, CHECKBOX_ROLES, collectConsent(), ConsentActionElement, ConsentCollection (+32 more)

### Community 32 - "scan-api-v1.ts"

Cohesion: 0.06
Nodes (42): ENTITLEMENT_PRODUCT_CODE, FULL_REPORT_PRODUCT, FullReportProduct, FullReportProductCode, fullReportProductCodeSchema, PRODUCT_CURRENCY, PRODUCT_PRICE_DISPLAY, PRODUCT_PRICE_MINOR_UNITS (+34 more)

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
Nodes (65): FONT_CODE_POINT_RANGES, APPLICABILITY_REASON_LABELS, APPLICABILITY_STATUS_LABELS, ATTENTION, COUNT_LABELS, DATE_FORMAT, DATE_TIME_FORMAT, MANUAL (+57 more)

### Community 42 - "Ambito del prodotto"

Cohesion: 0.29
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

### Community 48 - "Architettura"

Cohesion: 0.20
Nodes (10): Architettura, Catalogo 1.2.0 e baseline di consenso statica, Catalogo 1.3.0 e baseline aziendale statica, Configurazione e verifica, Confine Node di rete, Decisioni deliberate, Flusso additivo dei moduli di contatto, Motore deterministico e decisione: nessuna AI a runtime (+2 more)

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

Cohesion: 0.07
Nodes (42): assertOneShotGuards(), createAllowlistRestrictedTransport(), createOneShotExecutor(), dryRunOneShot(), end(), env, logger, loadOneShotAllowlist() (+34 more)

### Community 64 - "html/business.ts"

Cohesion: 0.09
Nodes (38): BUSINESS_VOCABULARY, BusinessAddressObservation, businessAddressSignals(), BusinessContactObservation, businessContactSignals(), BusinessIdentifierObservation, businessIdentifierSignals(), BusinessLabel (+30 more)

### Community 65 - "consent-evaluation.ts"

Cohesion: 0.23
Nodes (15): consentDefinition(), evaluateConsentCatalog(), completePage(), Consent, ConsentCoverage, containerActions(), coverage(), decision() (+7 more)

### Community 66 - "Layout & Structure"

Cohesion: 0.08
Nodes (23): Authentic content mapping — the ONLY deviations from original spec, Authority and scope, Browser Mockup Dashboard, Feature Grid, Final CTA & Footer, Hero Section, How It Works, Layout & Structure (+15 more)

### Community 67 - "report-preview.ts"

Cohesion: 0.09
Nodes (30): EvaluationRun, evaluationSummarySchema, ScanReport, summarizeEvaluations(), versionSchema, AUDIT_DISCLAIMER, DEFAULT_SCAN_USER_AGENT, PRODUCT_NAME (+22 more)

### Community 68 - "html.ts"

Cohesion: 0.09
Nodes (24): count, DocumentCandidate, documentCandidateSchema, hash, HTML_COLLECTION_LIMITS, htmlCollectionEvidenceSchema, HtmlEvidence, HtmlEvidenceData (+16 more)

### Community 69 - "Sicurezza dello scanner HTTP"

Cohesion: 0.15
Nodes (13): Buona condotta del crawler, Collector HTML: buffer, navigazione e minimizzazione, Confine implementato, Confine PostgreSQL, Coordinamento distribuito per origine, DNS, pinning e TLS, Health check, readiness e osservabilità, Limiti effettivi (+5 more)

### Community 70 - "ref_node_path"

Cohesion: 0.29
Nodes (5): terminal, track(), ref_node_os, ref_node_path, @playwright/test

### Community 71 - "summary.test.ts"

Cohesion: 0.09
Nodes (30): jurisdictionLabel(), COVERAGE_LABELS, formatDate(), OUTCOME_ORDER, ScanPreview(), CONFIDENCE_LABELS, FindingView, isTerminalScan() (+22 more)

### Community 72 - "entitlement.ts"

Cohesion: 0.09
Nodes (26): Preview, proprietà ed entitlement, entitlementExternalReferenceSchema, EntitlementGrant, EntitlementGrantResult, entitlementGrantResultSchema, entitlementGrantSchema, entitlementIdSchema, entitlementProductCodeSchema (+18 more)

### Community 73 - "Modello di conformità"

Cohesion: 0.25
Nodes (8): Catalogo tecnico 1.0.0, Copertura e limiti, Evidenze HTML statiche 1.0.0, Modello di conformità, Preview gratuita e stato commerciale, Selezione documentale multipagina, Versionamento e riproducibilità, ComplianceRule

### Community 74 - "paddle.ts"

Cohesion: 0.08
Nodes (33): isPaddleSignatureFresh(), PADDLE_API_BASE_URLS, PADDLE_API_KEY_PREFIXES, PADDLE_API_VERSION, PADDLE_API_VERSION_HEADER, PADDLE_CAPTURED_TRANSACTION_STATUSES, PADDLE_CUSTOM_DATA_INTENT_KEY, PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY (+25 more)

### Community 75 - "scan-lifecycle.ts"

Cohesion: 0.14
Nodes (17): canonicalScanRequestSchema, compare(), deriveScanTerminalStatus(), idempotencyKeySchema, managedScanJobSchema, messages, PublicScanError, PublicScanErrorCode (+9 more)

### Community 76 - "html/index.ts"

Cohesion: 0.09
Nodes (38): candidateForLink(), CandidateLabel, DocumentCandidateMatch, link(), ANTI_AUTOMATION_TOKENS, antiAutomationSignals(), ariaAssociationOf(), CONTACT_FORM_ATTRIBUTES (+30 more)

### Community 77 - "unlock-funnel.test.tsx"

Cohesion: 0.06
Nodes (36): api(), REPORT_ONLY, running, status(), Stub, terminal, widths, CorrectionPrompt() (+28 more)

### Community 78 - "scan-api.ts"

Cohesion: 0.03
Nodes (52): handlers, download, GET(), runtime, handlers, runtime, handlers, runtime (+44 more)

### Community 79 - "daemon.ts"

Cohesion: 0.07
Nodes (33): ParsedWorkerEnv, resolveWorkerExecutorMode(), runWorkerDaemon(), WorkerDaemonDependencies, createScanExecutor(), createWorkerHealthController(), LOOPBACK_HOSTS, respond() (+25 more)

### Community 80 - "resend-email-sender.test.ts"

Cohesion: 0.08
Nodes (23): message, NOW, AuthenticationEmail, AuthenticationEmailError, createUnavailableEmailSender(), AUTH_EMAIL_SUBJECT, AuthenticationEmailContent, AuthenticationEmailContentInput (+15 more)

### Community 81 - "html/consent.ts"

Cohesion: 0.17
Nodes (19): compare(), compositeTokens(), CONSENT_ACTION_PRIORITY, CONSENT_ACTION_VOCABULARY, CONSENT_CONTAINER_STRUCTURE, CONSENT_HINT_ATTRIBUTE_SOURCES, CONSENT_HINT_ELEMENTS, CONSENT_TOKENS (+11 more)

### Community 82 - "account.ts"

Cohesion: 0.17
Nodes (15): AccountId, accountIdSchema, AccountLookup, accountLookupSchema, AccountResolution, accountResolutionSchema, AuthProvider, authProviderSchema (+7 more)

### Community 83 - "contact-form/index.ts"

Cohesion: 0.12
Nodes (16): buildContactFormEvidenceIndex(), classificationCategory, collectedPages(), Draft, draftOf(), FormDetail, sorted(), packages_shared_dist_index_contact_form_index_priority (+8 more)

### Community 84 - "composition.ts"

Cohesion: 0.08
Nodes (21): Bucket, CodeThrottle, CodeThrottleDecision, CodeThrottleLimits, createMemoryCodeThrottle(), limits, originLimits, AUTH_BASE_PATH (+13 more)

### Community 85 - "business-evaluation.ts"

Cohesion: 0.20
Nodes (18): evaluateBusinessCatalog(), Business, BusinessCoverage, completePage(), coverage(), decision(), evaluateCorporateIndicatorsReview(), evaluateCorporateInfoFindability() (+10 more)

### Community 86 - "scan-api/compose.ts"

Cohesion: 0.08
Nodes (26): env, importGate(), createCheckoutGate(), createCheckoutStore(), createScanReadinessCheck(), withTimeout(), createLazyAccountResolver(), createRealScanApiEntry() (+18 more)

### Community 87 - "app/page.tsx"

Cohesion: 0.09
Nodes (30): CONTROLS, Flow, HomePage(), onSubmit(), PHASE_ORDER, isAbortError(), readReport(), ReadReportResult (+22 more)

### Community 88 - "robots.ts"

Cohesion: 0.10
Nodes (26): RFC-3986, CappedRobotsRequest, compilePattern(), decodePercentOctetsForRobots(), encodeNonAsciiOctets(), FetchRobotsDependencies, fetchRobotsPolicy(), matchLength() (+18 more)

### Community 89 - "consent/consent.test.ts"

Cohesion: 0.08
Nodes (30): packages_rules_dist_business, packages_rules_dist_business_evaluatebusinesscatalog, packages_rules_dist_consent, packages_rules_dist_consent_evaluateconsentcatalog, packages_rules_dist_contact_form, packages_rules_dist_contact_form_evaluatecontactformcatalog, evaluatedJob(), markets (+22 more)

### Community 90 - "contact-form-evaluation.ts"

Cohesion: 0.20
Nodes (19): evaluateContactFormCatalog(), completePage(), Contact, ContactCoverage, coverage(), decision(), evaluateContactMarketingReview(), evaluateContactPrivacyFindability() (+11 more)

### Community 91 - "crawler-etiquette.test.ts"

Cohesion: 0.13
Nodes (11): Scansione one-shot controllata, Scansione one-shot controllata, job, robotsOpts, StreamingRoute, DEFAULT_SCAN_LIMITS, DnsResolver, narrowScanLimits() (+3 more)

### Community 92 - "src/business.test.ts"

Cohesion: 0.09
Nodes (26): BUSINESS_CATALOG_VERSION, BUSINESS_SOURCE_REVIEW_DATE, businessIndex, index, input(), job(), CONSENT_CATALOG_VERSION, CONSENT_SOURCE_REVIEW_DATE (+18 more)

### Community 93 - "Runbook operativo"

Cohesion: 0.11
Nodes (18): 10. Backup e ripristino PostgreSQL (responsabilità infrastrutturale), 11. Rotazione dei segreti, 12. Incidente SSRF/egress, 13. Disabilitazione immediata di API o worker (gate esistenti), 14. Smoke test produttivo controllato, 15. Disservizio del fornitore email, 16. Attivazione del checkout Paddle (checklist), 17. Tentativi di acquisto ambigui e riconciliazione manuale (+10 more)

### Community 94 - "production-surface.test.ts"

Cohesion: 0.10
Nodes (19): authClient, authDialog, checkout, checkoutCapability, commercial, fontsDir, funnel, globals (+11 more)

### Community 95 - "postgres.ts"

Cohesion: 0.06
Nodes (53): AnonymousScanClaim, CheckoutCompletionResult, CheckoutEvent, CheckoutIntentMutationResult, CheckoutIntentOpenResult, CreateJobResult, JobMutationResult, ScanClaim (+45 more)

### Community 96 - "checkout.ts"

Cohesion: 0.09
Nodes (22): CHECKOUT_INTENT_ATTEMPT_SECONDS, CHECKOUT_INTENT_ERROR_CODES, CHECKOUT_INTENT_STATUSES, CHECKOUT_PROVIDER_REGISTRY, CHECKOUT_SCHEMA_VERSION, checkoutAttemptSecondsSchema, CheckoutCapability, checkoutCapabilitySchema (+14 more)

### Community 97 - "layout.tsx"

Cohesion: 0.10
Nodes (15): config, apps_web_src_app_globals, cabinetGrotesk, metadata, satoshi, ScanPage(), readCheckoutCapability(), PADDLE (+7 more)

### Community 98 - "renderReportPdf"

Cohesion: 0.28
Nodes (21): pdfText(), renderReportPdf(), applicabilityReason(), applicabilityStatus(), block(), blockHeight(), countsGrid(), cover() (+13 more)

### Community 99 - "retention.ts"

Cohesion: 0.31
Nodes (8): deletableJob(), entitlementProtection(), parseScanRetentionConfig(), protectedByCheckout(), runScanRetention(), ScanRetentionConfig, ScanRetentionOutcome, base

### Community 100 - "ScanRepository"

Cohesion: 0.07
Nodes (20): Account e proprietà delle scansioni, Driver e configurazione, Idempotenza e acquisizione, Lease, ownership e crash, Persistenza PostgreSQL dei job, Produzione futura, Retention e cancellazione automatica, Revisione statica del 20 settembre 2026 (+12 more)

### Community 101 - "paddle-client.ts"

Cohesion: 0.11
Nodes (23): createPaddleCheckoutClient(), matchedTransactionId(), PADDLE_MAX_RESPONSE_BYTES, PADDLE_REQUEST_TIMEOUT_MS, PaddleTransport, PaddleTransportRequest, PaddleTransportResponse, readCreatedTransactionId() (+15 more)

### Community 102 - "src/contact-form.ts"

Cohesion: 0.17
Nodes (27): businessRuleMetadata, businessSources(), defineCatalog(), technicalCatalog, consentRuleMetadata, consentSources(), CONTACT_FORM_SOURCE_REVIEW_DATE, contactFormRuleMetadata (+19 more)

### Community 103 - "ref_node_crypto"

Cohesion: 0.08
Nodes (28): account(), InsertedEntitlement, ownedScan(), repository, sandbox, scopeOf(), sandbox, base (+20 more)

### Community 106 - "application.test.ts"

Cohesion: 0.13
Nodes (16): packages_database_dist_index_repositoryunavailableerror, account, accountSetup(), anonymous, executor, identity, otherAccount, otherAnonymous (+8 more)

### Community 107 - "checkout/log.ts"

Cohesion: 0.10
Nodes (20): handlers, runtime, handlers, runtime, CHECKOUT_INTENT_EVENT, CHECKOUT_INTENT_OUTCOMES, CHECKOUT_WEBHOOK_EVENT, CHECKOUT_WEBHOOK_OUTCOMES (+12 more)

### Community 108 - "createMemoryScanRepository"

Cohesion: 0.16
Nodes (10): createMemoryScanRepository(), decodeIntent(), finalize(), mutate(), originOwned(), owned(), resolveIntent(), parseOriginLeaseOptions() (+2 more)

### Community 109 - "baseline-interactions.js"

Cohesion: 0.13
Nodes (19): clear, countryInput, esc(), form, marketButton, notices, phaseKeys, phases (+11 more)

### Community 110 - "createPostgresScanRepository"

Cohesion: 0.15
Nodes (24): build(), RepositoryUnavailableError, createPostgresScanRepository(), finalize(), mutate(), owned(), read(), currentOrUpdated() (+16 more)

### Community 111 - "auth-api.ts"

Cohesion: 0.11
Nodes (17): AuthJson, authResponse(), runtimeFor(), disabledResponse(), jsonResponse(), MAX_AUTH_API_BODY_BYTES, originAllowed(), originBudget() (+9 more)

### Community 112 - "observability.ts"

Cohesion: 0.14
Nodes (14): attemptSchema, createStructuredLogger(), internalCodeSchema, ObservabilityEntry, observabilityEntrySchema, ObservabilityEventName, ObservabilityFields, phaseSchema (+6 more)

### Community 113 - "contracts.ts"

Cohesion: 0.21
Nodes (11): collectorWithTransport(), createTransportEvidenceCollector(), limitations, ConnectionMetadata, FilteredResponseHeaders, messages, RETAINED_RESPONSE_HEADERS, SecureHttpProgress (+3 more)

### Community 115 - "auth-client.ts"

Cohesion: 0.14
Nodes (22): AuthSessionResult, CallOptions, claimScan(), ClaimScanResult, isAbortError(), positiveSeconds(), postJson(), problemCodeOf() (+14 more)

### Community 116 - "index.tsx"

Cohesion: 0.06
Nodes (23): Confini e dipendenze, Accessibilità e confini, Direzione grafica dell'interfaccia, Perché uno stile globale e non un CSS Module, Responsive, Tipografia, Token, Alert() (+15 more)

### Community 117 - "Deployment — audit pre-deployment provider-neutral"

Cohesion: 0.20
Nodes (10): 2. Ordine corretto di migrazione e avvio, 3. Porte e probe, 4. Deploy, restart, crash e rollback, 5. Cosa non deve mai essere esposto pubblicamente, 6. Garantito dal codice vs responsabilità dell'infrastruttura, 7.1 Paddle: ambienti, chiavi e notification destination, 7. Matrice delle variabili d'ambiente, 8. Preflight (+2 more)

### Community 118 - "html/collector.test.ts"

Cohesion: 0.08
Nodes (18): execute(), harness(), job, redactTransportUrl(), SecureHttpDocument, TlsMetadata, documentType(), fixture() (+10 more)

### Community 119 - "polling.ts"

Cohesion: 0.31
Nodes (9): DEFAULT_POLL_BUDGET_MS, DEFAULT_POLL_SCHEDULE, nextPollDelayMs(), PollSchedule, sleep(), fast, WatchOutcome, watchScan() (+1 more)

### Community 138 - "Extractable reusable UI patterns"

Cohesion: 0.14
Nodes (13): Alert, AuditDisclosure, Button, ExpandableDetail, Extractable reusable UI patterns, Field, FilterPills, KpiBlock (+5 more)

### Community 139 - "auth/log.ts"

Cohesion: 0.18
Nodes (16): AuthCompositionDeps, buildAuthentication(), AuthenticationEmailFailure, AuthenticationEmailSender, AUTH_EMAIL_DELIVERY_EVENT, AuthEmailDeliveryRecord, AuthLogLevel, AuthLogRecord (+8 more)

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

### Community 153 - "e2e-smoke.test.ts"

Cohesion: 0.16
Nodes (12): cleanup(), hasTestDatabase, nodeBodyToWeb(), pipeWebBody(), startHttpServer(), TerminalResource, waitForExit(), workerIndex (+4 more)

### Community 154 - "loop.test.ts"

Cohesion: 0.21
Nodes (8): execute(), Harness, makeLogger(), makeSleep(), reportFor(), startLoop(), packages_database_dist_index_originkeysha256, packages_shared_dist_index_observabilityentry

### Community 159 - "checkout-api.ts"

Cohesion: 0.12
Nodes (14): CheckoutHandlerOptions, CheckoutRequest, createCheckoutHandlers(), errorResponse(), jsonResponse(), MAX_CHECKOUT_BODY_BYTES, PaddleCheckoutClient, correlationIdFor() (+6 more)

### Community 160 - "ticker-band.tsx"

Cohesion: 0.32
Nodes (12): advanceTickerOffset(), reducedMotionServerSnapshot(), reducedMotionSnapshot(), subscribeReducedMotion(), Ticker(), REDUCED_MOTION_QUERY, TICKER_MIN_ITEMS, TICKER_SPEED_PX_PER_SECOND (+4 more)

### Community 161 - "auth-api-v1.ts"

Cohesion: 0.08
Nodes (23): AUTH_API_VERSION, AUTH_CODE_PATTERN, AUTH_EMAIL_MAX_LENGTH, authCodeRequestResponseV1Schema, AuthCodeRequestV1, authCodeRequestV1Schema, AuthCodeVerifyRequestV1, authCodeVerifyRequestV1Schema (+15 more)

### Community 162 - "check-entry.test.ts"

Cohesion: 0.13
Nodes (16): childEnv(), DAEMON_ENV, ENTRY, ENTRY_ARG, FixtureReport, importGraph(), require, ROOT_DIR (+8 more)

### Community 163 - "parseHtmlDocument"

Cohesion: 0.14
Nodes (27): Evidenze statiche per Cookie Policy e consenso, parse(), parseEvidence(), parseEvidence(), parse(), createStaticHtmlCollector(), limitations, parse() (+19 more)

### Community 164 - "src/evaluate.ts"

Cohesion: 0.08
Nodes (37): report(), evaluateCollectedEvidence(), historicalCatalog, evaluatedJob, ScanExecutorOptions, evaluateLocalFixture(), buildOfflineFixtureReport(), OfflineFixtureReportConfig (+29 more)

### Community 165 - "native.ts"

Cohesion: 0.23
Nodes (14): SecureTransportError, assertRemoteAddress(), checkAborted(), normalizedIp(), withDeadline(), singleHeader(), connect(), noDataAsEmpty() (+6 more)

### Community 166 - "auth-postgres.test.ts"

Cohesion: 0.19
Nodes (14): CLIENT_TOKEN, countRows(), get(), hasTestDatabase, poolOrThrow(), post(), readStatus(), requestCode() (+6 more)

### Community 167 - "Autenticazione senza password e sessioni"

Cohesion: 0.07
Nodes (24): DELETE(), handlers, runtime, Pool, Architettura dell'identità, Attivazione, in ordine (non eseguita in questo incremento), Autenticazione senza password e sessioni, Ciclo di vita di codice, sessione e logout (+16 more)

### Community 168 - "evaluateScanEvidence"

Cohesion: 0.23
Nodes (10): MVP deterministico senza AI, Integrazione documentale 1.1.0, job(), run(), check(), collect(), report(), request (+2 more)

### Community 169 - "scan-flow.test.tsx"

Cohesion: 0.10
Nodes (21): PreviewPage(), PreviewReportClient(), report(), buildPreviewResource(), JURISDICTIONS, LIMITATIONS, Region, Row (+13 more)

### Community 170 - "evidence-index.test.ts"

Cohesion: 0.71
Nodes (6): collected(), home(), link(), page(), record(), transport()

### Community 171 - "consent-evidence.ts"

Cohesion: 0.10
Nodes (18): CONSENT_COLLECTION_LIMITS, ConsentAction, consentActionElementSchema, consentActionSchema, ConsentCandidateSource, consentCandidateSourceSchema, consentCollectionEvidenceSchema, consentContainerElementSchema (+10 more)

### Community 172 - "paddle-webhook.test.ts"

Cohesion: 0.12
Nodes (15): PADDLE_WEBHOOK_MAX_BYTES, CONFIG, harness(), notification(), NOW_MS, NOW_SECONDS, post(), receive() (+7 more)

### Community 173 - "clientScopeHash"

Cohesion: 0.25
Nodes (9): Quote distribuite sulla creazione, clientScopeHash(), Account provider-neutral e proprietà delle scansioni, Application layer asincrono, Autenticazione senza password, Checkout Paddle: intento, notifica verificata e concessione, Semantica terminale e copertura tecnica, Quote di creazione distribuite (+1 more)

### Community 174 - "1. Topologia risultante"

Cohesion: 0.40
Nodes (5): 1.2 Worker — processo Node persistente, 1.3 PostgreSQL, 1.4 Comandi di manutenzione, 1.5 Strumenti locali (mai in produzione), 1. Topologia risultante

### Community 175 - "Prodotto commerciale, preview gratuita ed entitlement del report"

Cohesion: 0.16
Nodes (15): Prodotto commerciale, preview gratuita ed entitlement del report, readFirst(), Preview gratuita ed entitlement del report, Checkout lato server: cosa esiste e cosa manca, Limiti dichiarati di questo incremento, Matrice di autorizzazione delle superfici, Prodotto commerciale, preview gratuita ed entitlement del report, Stato commerciale dopo lo sblocco: pre-checkout e capability di pagamento (+7 more)

### Community 176 - "checkout-api.test.ts"

Cohesion: 0.14
Nodes (13): CONFIG, create(), harness(), HarnessOptions, Options, request(), PaddleCreateOutcome, records() (+5 more)

### Community 178 - "integration/checkout.test.ts"

Cohesion: 0.19
Nodes (14): Acquisto: POST /api/v1/scans/{scanId}/checkout, account(), completion(), digestOf(), draft(), eventId(), identified(), readyIntent() (+6 more)

### Community 179 - "scan-ownership.ts"

Cohesion: 0.16
Nodes (14): Account provider-neutral e proprietà delle scansioni, Job applicativi ed errori pubblici, clientScopeHashSchema, canAccessScan(), ScanClaimRequest, scanClaimRequestSchema, ScanOwnership, ScanPrincipal (+6 more)

### Community 180 - "CheckoutStore"

Cohesion: 0.12
Nodes (3): CheckoutGate, CheckoutGateDeps, CheckoutStore

### Community 181 - "checkout-v1.ts"

Cohesion: 0.15
Nodes (12): CHECKOUT_API_VERSION, CHECKOUT_ERROR_CODES, CHECKOUT_ERROR_STATUS, checkoutAlreadyUnlockedV1Schema, CheckoutErrorCode, checkoutErrorCodeSchema, checkoutErrorV1Schema, checkoutReadyV1Schema (+4 more)

### Community 182 - "http-v1.test.ts"

Cohesion: 0.30
Nodes (10): Errori pubblici, mapCreateScanRequestV1(), mapScanApplicationErrorV1(), mapScanDependencyUnavailableV1(), presentCreateScanResultV1(), presentReadReportResultV1(), presentReadScanStatusResultV1(), presentScanV1() (+2 more)

### Community 183 - "robots-differential.test.ts"

Cohesion: 0.18
Nodes (8): PATH_ALPHABET, PATTERN_ALPHABET, PatternCase, patternCases(), patternStrings(), RFC-9309, RobotsRule, rule()

### Community 184 - "readiness.test.ts"

Cohesion: 0.29
Nodes (5): GET(), check, GET(), healthResponse(), ScanReadinessDependencies

### Community 185 - "session-account.ts"

Cohesion: 0.29
Nodes (7): AuthGate, AccountIdResolver, createAccountResolver(), readUserId(), resolveAccountForUser(), Il seam delle letture scansioni, packages_shared_dist_index_email_code_auth_provider

### Community 186 - "dependencies"

Cohesion: 0.20
Nodes (10): dependencies, better-auth, next, pdfkit, react, react-dom, @site-compliance/database, @site-compliance/scanner-core (+2 more)

### Community 187 - "devDependencies"

Cohesion: 0.20
Nodes (10): devDependencies, jsdom, @playwright/test, postcss, tailwindcss, @tailwindcss/postcss, @types/pdfkit, @types/react (+2 more)

### Community 188 - "AuthDialogProps"

Cohesion: 0.27
Nodes (4): AuthDialog(), onKeyDown(), AuthDialogProps, AuthDialogState

### Community 189 - "scripts"

Cohesion: 0.22
Nodes (9): scripts, build, dev, start, test, test:browser, test:integration, test:smoke (+1 more)

### Community 190 - "ScanApiRequest"

Cohesion: 0.50
Nodes (3): AuthApiHandlers, callEveryRoute(), ScanApiRequest

### Community 191 - "store.ts"

Cohesion: 0.25
Nodes (7): packages_database_dist_index_checkoutcompletionrequest, packages_database_dist_index_checkoutcompletionresult, packages_database_dist_index_checkoutevent, packages_database_dist_index_checkoutintentdraft, packages_database_dist_index_checkoutintentmutationresult, packages_database_dist_index_checkoutintentopenresult, packages_database_dist_index_scanrepository

### Community 193 - "Contratto HTTP scansioni v1"

Cohesion: 0.33
Nodes (6): Contratto HTTP scansioni v1, Creazione futura: POST /api/v1/scans, Identità anonima del client, Notifica del fornitore: POST /api/v1/webhooks/paddle, Passo successivo, Report completo: GET /api/v1/scans/{scanId}/report

### Community 195 - "isPaddleApiKeyForEnvironment"

Cohesion: 0.50
Nodes (5): isPaddleCheckoutConfigured(), isProviderCredential(), plainValue(), web, isPaddleApiKeyForEnvironment()

## Knowledge Gaps

- **1293 isolated node(s):** `form`, `statusArea`, `reportArea`, `urlInput`, `countryInput` (+1288 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1746 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **38 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `typescript` connect `src/business.test.ts` to `package.json`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Why does `pg` connect `ref_node_crypto` to `retention.ts`, `database/package.json`, `ref_vitest`, `createPostgresScanRepository`, `postgres.ts`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **What connects `form`, `statusArea`, `reportArea` to the rest of the system?**
  _1293 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `scan-page-client.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10409745293466224 - nodes in this community are weakly interconnected._
- **Should `application/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Should `preflight.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09024390243902439 - nodes in this community are weakly interconnected._
- **Should `packages_shared_dist_index` be split into smaller, more focused modules?**
  _Cohesion score 0.09871794871794871 - nodes in this community are weakly interconnected._
