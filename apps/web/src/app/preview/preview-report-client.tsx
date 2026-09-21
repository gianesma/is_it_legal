"use client";

import { Alert, BrandGlyph, PillHeader } from "@site-compliance/ui";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { PRODUCT_NAME } from "@site-compliance/shared";
import { ReportView } from "../../lib/scan-ui/report-presenter";

/** Client wrapper for the development-only report preview. */
export function PreviewReportClient({ resource }: { resource: ScanResourceV1 }) {
  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:px-8">
      <PillHeader
        brand={
          <>
            <BrandGlyph className="h-4 w-4 text-indigo-600" />
            <span className="text-sm font-semibold">{PRODUCT_NAME}</span>
          </>
        }
        nav={<span className="text-zinc-400">anteprima report · fixture pubblica</span>}
      />
      <Alert variant="info" role="status" className="mt-6">
        <p>
          Anteprima di sviluppo con una fixture pubblica e redatta: nessun dato reale, nessuna
          scansione, nessuna rete. Il report reale usa gli stessi componenti e la stessa pipeline di
          presentazione.
        </p>
      </Alert>
      <ReportView resource={resource} onReset={() => window.scrollTo({ top: 0 })} />
    </main>
  );
}
