"use client";

import { Alert, BrandGlyph, PillHeader } from "@site-compliance/ui";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { PRODUCT_NAME } from "@site-compliance/shared";
import { ReportView } from "../../lib/scan-ui/report-presenter";

/** Client wrapper for the development-only report preview. */
export function PreviewReportClient({ resource }: { resource: ScanResourceV1 }) {
  return (
    <div className="nb-root nb-offset">
      <PillHeader
        brand={
          <>
            <BrandGlyph />
            <span>{PRODUCT_NAME}</span>
          </>
        }
        nav={<span>anteprima report · fixture pubblica</span>}
      />
      <main className="nb-wrap">
        <Alert variant="info" role="status">
          <p>
            Anteprima di sviluppo con una fixture pubblica e redatta: nessun dato reale, nessuna
            scansione, nessuna rete. Il report reale usa gli stessi componenti e la stessa pipeline
            di presentazione.
          </p>
        </Alert>
        <ReportView resource={resource} onReset={() => window.scrollTo({ top: 0 })} />
      </main>
    </div>
  );
}
