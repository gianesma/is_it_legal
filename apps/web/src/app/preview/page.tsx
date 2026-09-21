import { notFound } from "next/navigation";
import { buildPreviewResource } from "../../lib/scan-ui/preview-fixture";
import { PreviewReportClient } from "./preview-report-client";

/**
 * Development-only report preview with a public, redacted fixture: disabled by default,
 * available only with an explicit opt-in (SCAN_PREVIEW_REPORT=1) under `next dev`, and a
 * 404 everywhere else — in production builds and without the opt-in. No API, no cookies,
 * no network, no real data.
 */
export default function PreviewPage() {
  if (process.env.NODE_ENV !== "development" || process.env.SCAN_PREVIEW_REPORT !== "1") notFound();
  return <PreviewReportClient resource={buildPreviewResource()} />;
}
