-- Distributed per-origin coordination (forward-only; migrations 001-008 are not modified).
-- One active owner per origin across workers, processes and pools: claim, heartbeat renewal and
-- release all run through this table with the PostgreSQL clock (clock_timestamp). Only the
-- SHA-256 hex digest of the canonical origin is ever stored -- the same originKeySha256 used
-- by the quota counters -- never the origin, a hostname or a URL.
--
-- Legacy rows: jobs and quota counters created before this migration have no lease row and
-- are treated as absent-origin rows at claim time, so the transition is prudent and serializes
-- the pre-coordination state without rewriting it; future transitions can distinguish the two
-- states from the released_at/acquired_at columns without a second migration over the value.
CREATE TABLE scan_origin_leases (
  origin_hash text PRIMARY KEY CHECK (origin_hash ~ '^[0-9a-f]{64}$'),
  owner_token text CHECK (owner_token ~ '^[A-Za-z0-9_-]{1,120}$'),
  scan_job_id text CHECK (scan_job_id ~ '^[A-Za-z0-9_-]{1,120}$'),
  acquired_at timestamptz,
  expires_at timestamptz,
  released_at timestamptz,
  next_allowed_at timestamptz NOT NULL,
  CHECK (acquired_at IS NULL OR isfinite(acquired_at)),
  CHECK (expires_at IS NULL OR isfinite(expires_at)),
  CHECK (released_at IS NULL OR isfinite(released_at)),
  CHECK (isfinite(next_allowed_at)),
  -- Exactly two states: held by an owner, or released with a cooldown deadline.
  CHECK (
    (owner_token IS NOT NULL AND scan_job_id IS NOT NULL AND expires_at IS NOT NULL
     AND acquired_at IS NOT NULL AND released_at IS NULL)
    OR
    (owner_token IS NULL AND scan_job_id IS NULL AND expires_at IS NULL
     AND acquired_at IS NOT NULL AND released_at IS NOT NULL)
  )
);

-- Released rows are only read by the claim take-over path (by primary key) and by the
-- bounded retention sweep (by deadline); the partial index covers the latter.
CREATE INDEX scan_origin_leases_released_idx ON scan_origin_leases (next_allowed_at)
  WHERE owner_token IS NULL;
