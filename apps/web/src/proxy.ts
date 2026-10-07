import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { checkoutCspEnvironment, contentSecurityPolicy } from "./lib/csp";

/**
 * The one thing this application puts in front of a request: the Content Security Policy of the scan
 * page, and of nothing else.
 *
 * It is scoped by the matcher below to `/scans/{scanId}` — the page that can load the checkout
 * library — because that is the only page with a third-party script in it. Every other route of this
 * application keeps exactly the behaviour it had before this file existed: no policy, no added
 * origin, no header. That is deliberate and it is the whole design: a policy is only worth
 * reviewing if it is narrow enough to read, and a change that cannot touch the other pages cannot
 * weaken them.
 *
 * The nonce is generated per request and set twice, as Next.js requires: on the request headers,
 * from which the framework reads it and stamps it onto its own scripts while rendering, and on the
 * response, where the browser enforces it. The value is unpredictable and single-use, which is what
 * makes an injected inline script unable to execute even if it could reach the document.
 *
 * Nothing here authenticates anybody. The policy is a browser control, not an authorization check,
 * and the routes behind it still refuse an anonymous caller on their own.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = contentSecurityPolicy({
    nonce,
    development: process.env.NODE_ENV !== "production",
    checkout: checkoutCspEnvironment(process.env),
  });

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  /**
   * The scan page and nothing else. A scan identifier that matches no other route cannot widen this
   * pattern, and the API routes are outside it by construction.
   */
  matcher: "/scans/:scanId",
};
