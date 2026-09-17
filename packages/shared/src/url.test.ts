import { describe, expect, it } from "vitest";
import { isPublicIp, parsePublicHttpUrl, publicHttpUrlSchema } from "./url.js";

describe("URL security gate", () => {
  it("blocks Azure platform IPs even in alternate DNS answer notation", () => {
    expect(isPublicIp("0xa83f8110")).toBe(false);
  });
  it.each([
    "file:///etc/passwd",
    "ftp://example.com",
    "gopher://example.com",
    "javascript:alert(1)",
    "//example.com",
    "https:example.com",
    "http:///example.com",
    "not a URL",
    "http://localhost",
    "http://localhost.localdomain",
    "http://LOCALHOST./",
    "http://a.localhost/",
    "http://printer.local",
    "http://intranet",
    "http://service.internal",
    "http://host.lan",
    "http://metadata.google.internal",
    "http://metadata.goog",
    "http://169.254.169.254/latest/meta-data/",
    "http://100.100.100.200",
    "http://168.63.129.16",
    "http://0.0.0.0",
    "http://127.0.0.1",
    "http://127.9.8.7",
    "http://10.0.0.1",
    "http://172.16.0.1",
    "http://172.31.255.255",
    "http://192.168.0.1",
    "http://169.254.1.2",
    "http://100.64.0.1",
    "http://198.18.0.1",
    "http://192.0.2.1",
    "http://224.0.0.1",
    "http://255.255.255.255",
    "http://2130706433",
    "http://0x7f000001",
    "http://0177.0.0.1",
    "http://127.1",
    "http://%31%32%37.0.0.1",
    "http://[::1]",
    "http://[::]",
    "http://[fc00::1]",
    "http://[fd00:ec2::254]",
    "http://[fe80::1]",
    "http://[::ffff:127.0.0.1]",
    "http://[::ffff:7f00:1]",
    "http://[2001:db8::1]",
    "http://[2002:7f00:1::]",
    "http://[64:ff9b::7f00:1]",
    "http://[fe80::1%25eth0]",
    "https://user:secret@example.com",
    "https://example.com@127.0.0.1",
    "https://example.com:8080",
    "https://exa_mple.com",
    "https://example.com\n",
    "https://example.com\\@127.0.0.1",
  ])("rejects %s", (input) => expect(publicHttpUrlSchema.safeParse(input).success).toBe(false));

  it.each([
    "https://example.com/",
    "http://example.com/",
    "https://8.8.8.8/",
    "https://[2606:4700:4700::1111]/",
  ])("accepts public syntax %s without fetching", (url) =>
    expect(parsePublicHttpUrl(url)).toBe(url),
  );
  it("canonicalizes a hostname and strips fragments", () => {
    expect(parsePublicHttpUrl("HTTPS://Example.COM.:443/path?q=1#section")).toBe(
      "https://example.com/path?q=1",
    );
  });
  it("rejects oversized input", () =>
    expect(publicHttpUrlSchema.safeParse(`https://example.com/${"a".repeat(2048)}`).success).toBe(
      false,
    ));
  it("does not assume DNS-looking strings are IP addresses", () =>
    expect(isPublicIp("public.example.com")).toBe(false));
});
