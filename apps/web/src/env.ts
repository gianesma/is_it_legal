import { parseWebEnv } from "@site-compliance/shared";

// This module is imported only by the server layout. Never expose database configuration.
// The rate-limit switch is an input like the API switch: the shared schema is the one that
// refuses, fail-closed, a production API enabled without rate limiting, and it can only apply
// that rule to a value it receives. No validation is duplicated or relaxed here.
export const env = parseWebEnv({
  NODE_ENV: process.env.NODE_ENV,
  SCAN_API_ENABLED: process.env.SCAN_API_ENABLED,
  SCAN_RATE_LIMIT_ENABLED: process.env.SCAN_RATE_LIMIT_ENABLED,
});
