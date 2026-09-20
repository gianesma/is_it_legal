import { parseWebEnv } from "@site-compliance/shared";

// This module is imported only by the server layout. Never expose database configuration.
export const env = parseWebEnv({
  NODE_ENV: process.env.NODE_ENV,
  SCAN_API_ENABLED: process.env.SCAN_API_ENABLED,
});
