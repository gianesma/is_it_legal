-- Rate-limiting counters for scan creation: fixed windows aligned to the epoch, one row per
-- (scope, window, key). Keys are SHA-256 hex only — the client key is the existing
-- client_scope_hash and the origin key is the SHA-256 of the canonical origin — so no URL,
-- cookie or IP address is ever stored here. Forward-only: migrations 001-006 are not modified.
-- Expired windows of the touched keys are removed by the bounded cleanup inside the creation
-- transaction; no scheduled sweeper exists yet.
CREATE TABLE scan_quota_counters (
  scope text NOT NULL CHECK (scope IN ('client', 'origin')),
  window_start bigint NOT NULL CHECK (window_start >= 0),
  key text NOT NULL CHECK (key ~ '^[0-9a-f]{64}$'),
  count integer NOT NULL CHECK (count >= 0),
  PRIMARY KEY (scope, window_start, key)
);
