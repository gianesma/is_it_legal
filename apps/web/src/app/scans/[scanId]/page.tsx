import { scanIdV1Schema } from "@site-compliance/shared/scan-api-v1";
import { notFound } from "next/navigation";
import { ScanPageClient } from "../../../lib/scan-ui/scan-page-client";

export default async function ScanPage({ params }: { params: Promise<{ scanId: string }> }) {
  const { scanId } = await params;
  if (!scanIdV1Schema.safeParse(scanId).success) notFound();
  return <ScanPageClient key={scanId} scanId={scanId} />;
}
