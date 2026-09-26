# Complete local dependency trees

Generated from actual import/export declarations, including workspace public exports mapped to their source equivalents and type-only edges. External node_modules are excluded. Repeated subtrees are explicitly marked to keep a complete deduplicated graph. Shared index re-exports pull in nonvisual schemas; these are discovery edges, not permission to change backend or mandatory generation payload. No production UI imports the transport, worker or database directly. Aliases: none; relative imports and public workspace exports only.

## / — production homepage, declaration form, scan lifecycle, report

Entry: `apps/web/src/app/page.tsx`.

```text
- apps/web/src/app/page.tsx
  - packages/shared/src/index.ts
    - packages/shared/src/domain.ts
      - packages/shared/src/url.ts
    - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/env.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/identity.ts
    - packages/shared/src/html.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/consent-evidence.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/html.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/business-evidence.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/consent-evidence.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/contact-form-evidence.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/business-evidence.ts (already expanded above)
      - packages/shared/src/consent-evidence.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/site-evidence-index.ts
      - packages/shared/src/html.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/scan-lifecycle.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/html.ts (already expanded above)
    - packages/shared/src/observability.ts
      - packages/shared/src/scan-lifecycle.ts (already expanded above)
    - packages/shared/src/migration-expectations.ts
    - packages/shared/src/identity.ts (already expanded above)
  - packages/shared/src/scan-api-v1.ts
    - packages/shared/src/domain.ts (already expanded above)
    - packages/shared/src/scan-lifecycle.ts (already expanded above)
  - packages/ui/src/index.tsx
  - apps/web/src/lib/scan-ui/client.ts
    - packages/shared/src/index.ts (already expanded above)
    - packages/shared/src/scan-api-v1.ts (already expanded above)
    - apps/web/src/lib/scan-ui/countries.ts
  - apps/web/src/lib/scan-ui/polling.ts
  - apps/web/src/lib/scan-ui/countries.ts (already expanded above)
  - apps/web/src/lib/scan-ui/market-selector.tsx
    - apps/web/src/lib/scan-ui/countries.ts (already expanded above)
  - apps/web/src/lib/scan-ui/summary.ts
    - packages/shared/src/scan-api-v1.ts (already expanded above)
    - apps/web/src/lib/scan-ui/report-i18n.ts
  - apps/web/src/lib/scan-ui/report-presenter.tsx
    - packages/shared/src/scan-api-v1.ts (already expanded above)
    - packages/ui/src/index.tsx (already expanded above)
    - apps/web/src/lib/scan-ui/report-view.ts
      - packages/shared/src/index.ts (already expanded above)
      - packages/shared/src/scan-api-v1.ts (already expanded above)
      - apps/web/src/lib/scan-ui/report-i18n.ts (already expanded above)
      - apps/web/src/lib/scan-ui/summary.ts (already expanded above)
    - apps/web/src/lib/scan-ui/summary.ts (already expanded above)
```

## Shared route layout

```text
- apps/web/src/app/layout.tsx
  - packages/shared/src/index.ts
    - packages/shared/src/domain.ts
      - packages/shared/src/url.ts
    - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/env.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/identity.ts
    - packages/shared/src/html.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/consent-evidence.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/html.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/business-evidence.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/consent-evidence.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/contact-form-evidence.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/business-evidence.ts (already expanded above)
      - packages/shared/src/consent-evidence.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/site-evidence-index.ts
      - packages/shared/src/html.ts (already expanded above)
      - packages/shared/src/url.ts (already expanded above)
    - packages/shared/src/scan-lifecycle.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/html.ts (already expanded above)
    - packages/shared/src/observability.ts
      - packages/shared/src/scan-lifecycle.ts (already expanded above)
    - packages/shared/src/migration-expectations.ts
    - packages/shared/src/identity.ts (already expanded above)
  - apps/web/src/env.ts
    - packages/shared/src/index.ts (already expanded above)
  - apps/web/src/app/globals.css
```

## /preview — development-only report fixture

Entry: `apps/web/src/app/preview/page.tsx`. Not the production report route; the production terminal branch invokes the same report presenter from /.

```text
- apps/web/src/app/preview/page.tsx
  - apps/web/src/lib/scan-ui/preview-fixture.ts
    - packages/shared/src/index.ts
      - packages/shared/src/domain.ts
        - packages/shared/src/url.ts
      - packages/shared/src/url.ts (already expanded above)
      - packages/shared/src/env.ts
        - packages/shared/src/domain.ts (already expanded above)
        - packages/shared/src/identity.ts
      - packages/shared/src/html.ts
        - packages/shared/src/domain.ts (already expanded above)
        - packages/shared/src/url.ts (already expanded above)
      - packages/shared/src/consent-evidence.ts
        - packages/shared/src/domain.ts (already expanded above)
        - packages/shared/src/html.ts (already expanded above)
        - packages/shared/src/url.ts (already expanded above)
      - packages/shared/src/business-evidence.ts
        - packages/shared/src/domain.ts (already expanded above)
        - packages/shared/src/consent-evidence.ts (already expanded above)
        - packages/shared/src/url.ts (already expanded above)
      - packages/shared/src/contact-form-evidence.ts
        - packages/shared/src/domain.ts (already expanded above)
        - packages/shared/src/business-evidence.ts (already expanded above)
        - packages/shared/src/consent-evidence.ts (already expanded above)
        - packages/shared/src/url.ts (already expanded above)
      - packages/shared/src/site-evidence-index.ts
        - packages/shared/src/html.ts (already expanded above)
        - packages/shared/src/url.ts (already expanded above)
      - packages/shared/src/scan-lifecycle.ts
        - packages/shared/src/domain.ts (already expanded above)
        - packages/shared/src/html.ts (already expanded above)
      - packages/shared/src/observability.ts
        - packages/shared/src/scan-lifecycle.ts (already expanded above)
      - packages/shared/src/migration-expectations.ts
      - packages/shared/src/identity.ts (already expanded above)
    - packages/shared/src/scan-api-v1.ts
      - packages/shared/src/domain.ts (already expanded above)
      - packages/shared/src/scan-lifecycle.ts (already expanded above)
  - apps/web/src/app/preview/preview-report-client.tsx
    - packages/ui/src/index.tsx
    - packages/shared/src/scan-api-v1.ts (already expanded above)
    - packages/shared/src/index.ts (already expanded above)
    - apps/web/src/lib/scan-ui/report-presenter.tsx
      - packages/shared/src/scan-api-v1.ts (already expanded above)
      - packages/ui/src/index.tsx (already expanded above)
      - apps/web/src/lib/scan-ui/report-view.ts
        - packages/shared/src/index.ts (already expanded above)
        - packages/shared/src/scan-api-v1.ts (already expanded above)
        - apps/web/src/lib/scan-ui/report-i18n.ts
        - apps/web/src/lib/scan-ui/summary.ts
          - packages/shared/src/scan-api-v1.ts (already expanded above)
          - apps/web/src/lib/scan-ui/report-i18n.ts (already expanded above)
      - apps/web/src/lib/scan-ui/summary.ts (already expanded above)
```

## Generation context selection

Reproduction: page.tsx + packages/ui/src/index.tsx + market-selector.tsx + report-presenter.tsx + compact theme summary + routes.md semantic inventory. Exact state/copy context: countries.ts, summary.ts, report-view.ts, report-i18n.ts, identity.ts; budget these as required ranges or compact excerpts, not entire shared schema barrel. Current report fixture is public synthetic data; no external reference site should be opened or used. Backend schemas, environment settings, API routes and tests are not visual context payload. RootLayout gives actual font setup. No .env, credentials or real scan output needed.
