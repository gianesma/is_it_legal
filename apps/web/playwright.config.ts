import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
    env: { SCAN_API_ENABLED: "false", NEXT_TELEMETRY_DISABLED: "1" },
  },
});
