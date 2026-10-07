import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * The development server the browser tests drive.
 *
 * `SCAN_API_ENABLED` stays off: every scan endpoint these tests observe is fulfilled by the test
 * itself, and the flag is what keeps a stray request from ever reaching a real scanner.
 *
 * The provider block below is the other half of the fixture. The payment surface only exists when
 * the deployment declares a complete provider — the capability, and with it the Content Security
 * Policy of the scan page, is resolved from these variables — so a browser test of a payment needs
 * a deployment that has one. Every value is a *shape* and never a credential: no account, no price
 * and no notification destination behind any of them, and no test presses anything that would cost
 * money, because the checkout library is never reached either. The one request the page makes to
 * the provider's CDN is fulfilled by `payment.spec.ts` with a script this repository wrote.
 */
const sandboxProvider = {
  SCAN_CHECKOUT_PROVIDER: "paddle",
  PADDLE_ENVIRONMENT: "sandbox",
  PADDLE_API_KEY: `pdl_sdbx_apikey_${"a".repeat(32)}`,
  PADDLE_PRICE_ID_FULL_REPORT: `pri_${"b".repeat(26)}`,
  PADDLE_WEBHOOK_SECRET: `pdl_ntfset_${"c".repeat(32)}`,
  PADDLE_CLIENT_TOKEN: `test_${"d".repeat(27)}`,
} as const;

export default defineConfig({
  testDir: "./browser-tests",
  outputDir: join(tmpdir(), "site-compliance-browser-tests"),
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3100", channel: "msedge", screenshot: "only-on-failure" },
  webServer: {
    command: "node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3100",
    url: "http://127.0.0.1:3100/api/health/live",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      SCAN_API_ENABLED: "false",
      NEXT_TELEMETRY_DISABLED: "1",
      ...sandboxProvider,
    },
  },
});
