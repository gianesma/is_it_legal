import { scanIdV1Schema } from "@site-compliance/shared/scan-api-v1";
import { notFound } from "next/navigation";
import { ScanPageClient } from "../../../lib/scan-ui/scan-page-client";
import { readCheckoutCapability } from "../../../lib/scan-ui/checkout-capability";

export default async function ScanPage({ params }: { params: Promise<{ scanId: string }> }) {
  const { scanId } = await params;
  if (!scanIdV1Schema.safeParse(scanId).success) notFound();
  // The commercial capability is resolved here, on the server, and travels to the client as data:
  // no component decides whether a payment is possible, and nothing about it is read from the
  // browser. A scan page never starts a payment on its own — it only knows whether it could.
  return (
    <ScanPageClient key={scanId} scanId={scanId} checkout={readCheckoutCapability(process.env)} />
  );
}
