import { isPublicIp, parsePublicHttpUrl } from "@site-compliance/shared";

export const DEFAULT_SCAN_LIMITS = Object.freeze({
  maxRedirects: 5,
  maxResponseBytes: 2 * 1024 * 1024,
  maxTotalResponseBytes: 10 * 1024 * 1024,
  requestTimeoutMs: 10_000,
  scanTimeoutMs: 60_000,
  maxPages: 10,
  maxRequests: 50,
  maxConcurrentRequestsPerScan: 1,
});

/** Must return ALL A and AAAA answers. The native transport additionally bounds resolution time. */
export type DnsResolver = (hostname: string) => Promise<readonly string[]>;

/** Standalone preflight only: for real IO use the Node-only transport, which also pins the socket. */
export async function validateDestination(input: string, resolve: DnsResolver) {
  const normalizedUrl = parsePublicHttpUrl(input);
  const hostname = new URL(normalizedUrl).hostname.replace(/^\[|\]$/g, "");
  const addresses = isPublicIp(hostname) ? [hostname] : await resolve(hostname);
  if (!addresses.length || addresses.some((address) => !isPublicIp(address))) {
    throw new Error("DNS destination is not exclusively public unicast");
  }
  return { url: normalizedUrl, hostname, addresses: [...new Set(addresses)] };
}

/** Must be called on every redirect, with automatic redirect following disabled. */
export async function validateRedirect(
  currentUrl: string,
  location: string,
  redirectsFollowed: number,
  resolve: DnsResolver,
) {
  if (
    !Number.isInteger(redirectsFollowed) ||
    redirectsFollowed < 0 ||
    redirectsFollowed >= DEFAULT_SCAN_LIMITS.maxRedirects
  )
    throw new Error("Redirect limit exceeded");
  parsePublicHttpUrl(currentUrl);
  if (/[\s\\\u0000-\u001f\u007f]/u.test(location)) throw new Error("Unsafe redirect location");
  return validateDestination(new URL(location, currentUrl).href, resolve);
}
