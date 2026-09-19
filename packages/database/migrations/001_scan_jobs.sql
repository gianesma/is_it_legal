CREATE TABLE IF NOT EXISTS schema_migrations (
  name text PRIMARY KEY,
  checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE scan_jobs (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  request jsonb NOT NULL CHECK (jsonb_typeof(request) = 'object'),
  request_fingerprint text NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  idempotency_key text UNIQUE CHECK (idempotency_key ~ '^[A-Za-z0-9_.:-]{1,128}$'),
  catalog_version text NOT NULL CHECK (catalog_version IN ('1.0.0', '1.1.0')),
  status text NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'partial', 'failed')),
  phase text NOT NULL CHECK (phase IN ('waiting', 'validating_target', 'collecting_evidence', 'evaluating', 'finalizing', 'completed')),
  attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  report jsonb CHECK (jsonb_typeof(report) = 'object'),
  public_error jsonb CHECK (jsonb_typeof(public_error) = 'object'),
  ownership_token text UNIQUE CHECK (ownership_token ~ '^[A-Za-z0-9_-]{1,120}$'),
  lease_expires_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  started_at timestamptz,
  finished_at timestamptz,
  CHECK (isfinite(created_at) AND isfinite(updated_at)),
  CHECK (updated_at >= created_at),
  CHECK (started_at IS NULL OR (isfinite(started_at) AND started_at >= created_at AND updated_at >= started_at)),
  CHECK (finished_at IS NULL OR (isfinite(finished_at) AND finished_at = updated_at)),
  CHECK (lease_expires_at IS NULL OR isfinite(lease_expires_at)),
  CHECK ((status IN ('completed', 'partial')) = (report IS NOT NULL)),
  CHECK ((status = 'failed') = (public_error IS NOT NULL)),
  CHECK (report IS NULL OR public_error IS NULL),
  CHECK ((status IN ('completed', 'partial', 'failed')) = (finished_at IS NOT NULL)),
  CHECK ((status = 'running' AND ownership_token IS NOT NULL AND lease_expires_at IS NOT NULL)
      OR (status <> 'running' AND ownership_token IS NULL AND lease_expires_at IS NULL)),
  CHECK ((status = 'queued' AND phase = 'waiting' AND attempt = 0 AND started_at IS NULL AND updated_at = created_at)
      OR (status <> 'queued' AND attempt >= 1 AND started_at IS NOT NULL)),
  CHECK ((status IN ('completed', 'partial') AND phase = 'completed')
      OR (status IN ('running', 'failed') AND phase IN ('validating_target', 'collecting_evidence', 'evaluating', 'finalizing'))
      OR (status = 'queued' AND phase = 'waiting')),
  CHECK (report IS NULL OR (
    report #>> '{job,id}' IS NOT DISTINCT FROM id AND
    report #>> '{job,status}' IS NOT DISTINCT FROM status AND
    report #> '{job,request}' IS NOT DISTINCT FROM request AND
    report #>> '{evaluationRun,catalogVersion}' IS NOT DISTINCT FROM catalog_version)),
  CHECK (public_error IS NULL OR (
    public_error ->> 'phase' IS NOT DISTINCT FROM phase AND
    public_error ->> 'code' IS NOT NULL AND
    public_error ->> 'code' IN ('invalid_input', 'destination_blocked', 'connection_failed', 'timeout', 'scan_limit', 'internal_error', 'unsupported_catalog', 'idempotency_conflict', 'not_found') AND
    jsonb_typeof(public_error -> 'message') IS NOT DISTINCT FROM 'string' AND
    jsonb_typeof(public_error -> 'retryable') IS NOT DISTINCT FROM 'boolean'))
);

CREATE INDEX scan_jobs_queue ON scan_jobs (created_at, id COLLATE "C") WHERE status = 'queued';
CREATE INDEX scan_jobs_recovery ON scan_jobs (lease_expires_at, created_at, id COLLATE "C") WHERE status = 'running';
