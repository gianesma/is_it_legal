import ipaddr from "ipaddr.js";
import { z } from "zod";

/** Conservative public-unicast policy, also used on every future DNS answer. */
export function isPublicIp(value: string): boolean {
  const address = value.replace(/^\[|\]$/g, "");
  if (!ipaddr.isValid(address)) return false;
  const parsed = ipaddr.parse(address);
  // Check the canonical address, including nonstandard IP notation in DNS adapters.
  // Azure WireServer is globally numbered but reserved for platform services.
  if (parsed.toString() === "168.63.129.16") return false;
  if (parsed.range() !== "unicast") return false;
  // Accept native global IPv6 only; exclude transition, mapped and special ranges.
  if (parsed.kind() === "ipv6") {
    return parsed.match(ipaddr.parse("2000::"), 3);
  }
  return true;
}

/** Syntax/IP gate only. Success is NEVER authorization to fetch or browse. */
export function parsePublicHttpUrl(input: string): string {
  if (input.length > 2048 || /[\s\\\u0000-\u001f\u007f]/u.test(input)) {
    throw new Error(
      "URL contains whitespace, control characters, backslashes or exceeds 2048 characters",
    );
  }
  if (!/^https?:\/\/[^/]/i.test(input)) throw new Error("Only absolute HTTP(S) URLs are accepted");
  const url = new URL(input);
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new Error("Unsupported protocol");
  if (url.username || url.password) throw new Error("Credentials in URLs are forbidden");
  if (url.port && !["80", "443"].includes(url.port))
    throw new Error("Only ports 80 and 443 are accepted");
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const address = hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(address)) {
    if (!isPublicIp(address)) throw new Error("Non-public IP destination is forbidden");
  } else {
    const labels = hostname.split(".");
    const blockedSuffixes = [
      "localhost",
      "localdomain",
      "local",
      "internal",
      "home",
      "lan",
      "test",
      "invalid",
      "onion",
      "arpa",
    ];
    if (
      labels.length < 2 ||
      hostname.length > 253 ||
      labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      blockedSuffixes.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)) ||
      ["metadata.google.internal", "metadata.goog", "instance-data.ec2.internal"].includes(hostname)
    ) {
      throw new Error("Local, reserved or malformed hostname is forbidden");
    }
  }
  url.hostname = hostname;
  url.hash = "";
  return url.href;
}

export const publicHttpUrlSchema = z.string().transform((input, context) => {
  try {
    return parsePublicHttpUrl(input);
  } catch {
    context.addIssue({
      code: "custom",
      message: "Expected a public HTTP(S) URL without credentials, on port 80 or 443",
    });
    return z.NEVER;
  }
});
