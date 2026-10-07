-- Provider-neutral commercial entitlements (forward-only; migrations 001-011 are not modified).
--
-- One row records that one account bought one product for one scan. No payment provider is named
-- by this schema, and no email address, receipt, card, tax identifier or other personal data is
-- stored: an entitlement carries three opaque identifiers, a stable product key, a provider key
-- and that provider's own transaction reference, and nothing else.
--
-- `status` stores only 'active' and 'revoked'. The third observable state, 'expired', is derived
-- from `expires_at` against the PostgreSQL clock on every read instead of being persisted: a
-- stored 'expired' would need a sweep that a stopped process silently skips, and could contradict
-- its own `expires_at`. Deriving it keeps a single source of truth, needs no write on expiry, and
-- produces exactly the same observable outcome for every caller.
--
-- A grant never rewrites a scan, a report or an account: the row is purely additive, and both
-- foreign keys are RESTRICT (never CASCADE, never SET NULL), so deleting an account or a scan can
-- neither erase nor silently orphan a purchase. The retention sweep therefore removes the
-- entitlements of a scan explicitly, in the same transaction and before the scan itself, rather
-- than letting this foreign key fail a whole batch.
CREATE TABLE report_entitlements (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  account_id text NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
  scan_id text NOT NULL REFERENCES scan_jobs (id) ON DELETE RESTRICT,
  product_code text NOT NULL CHECK (product_code ~ '^[a-z0-9][a-z0-9_]{0,63}$'),
  status text NOT NULL CHECK (status IN ('active', 'revoked')),
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz,
  revoked_at timestamptz,
  provider text NOT NULL CHECK (provider ~ '^[a-z0-9][a-z0-9._-]{0,31}$'),
  external_reference text CHECK (external_reference ~ '^[!-~]{1,255}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (isfinite(granted_at) AND isfinite(created_at) AND isfinite(updated_at)),
  CHECK (expires_at IS NULL OR (isfinite(expires_at) AND expires_at > granted_at)),
  CHECK (revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at >= granted_at)),
  -- Revocation is timestamped exactly when it happened, and only then.
  CHECK ((status = 'revoked') = (revoked_at IS NOT NULL))
);

-- One product is granted at most once per account per scan. This is also the index the service
-- uses to look an entitlement up, so no second index is needed for that read.
CREATE UNIQUE INDEX report_entitlements_grant_idx
  ON report_entitlements (account_id, scan_id, product_code);

-- A provider reference is idempotent and unique when present: replaying the same notification can
-- never create a second entitlement, while a provider that supplies no reference stores NULL and
-- is not constrained by this index.
CREATE UNIQUE INDEX report_entitlements_provider_reference_idx
  ON report_entitlements (provider, external_reference)
  WHERE external_reference IS NOT NULL;

-- Serves the retention sweep, which selects the entitlements of the scans it is about to delete.
CREATE INDEX report_entitlements_scan_idx ON report_entitlements (scan_id);

-- An entitlement is valid only for the account that owns the scan. That is not expressible as a
-- foreign key, so an INSERT trigger enforces it. The check is race-free without an extra lock:
-- `scan_jobs.account_id` is written exactly once, from NULL to a value, by the claim carved out in
-- migration 010, and every later change to it is rejected there -- so a scan that already has an
-- owner can never be transferred to the account this row would have to match.
CREATE FUNCTION enforce_report_entitlement_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  owner_id text;
BEGIN
  SELECT account_id INTO owner_id FROM scan_jobs WHERE id = NEW.scan_id;
  IF owner_id IS DISTINCT FROM NEW.account_id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid report entitlement ownership';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER report_entitlements_owner
  BEFORE INSERT ON report_entitlements
  FOR EACH ROW EXECUTE FUNCTION enforce_report_entitlement_owner();

-- A grant is immutable apart from the single active -> revoked transition. `expires_at` is data,
-- never an update, so an entitlement cannot be prolonged; a revoked row can never be reactivated,
-- reassigned or reused. Only `updated_at` may change alongside the revocation.
CREATE FUNCTION enforce_report_entitlement_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR
     NEW.account_id IS DISTINCT FROM OLD.account_id OR
     NEW.scan_id IS DISTINCT FROM OLD.scan_id OR
     NEW.product_code IS DISTINCT FROM OLD.product_code OR
     NEW.granted_at IS DISTINCT FROM OLD.granted_at OR
     NEW.expires_at IS DISTINCT FROM OLD.expires_at OR
     NEW.provider IS DISTINCT FROM OLD.provider OR
     NEW.external_reference IS DISTINCT FROM OLD.external_reference OR
     NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid report entitlement update';
  END IF;
  IF OLD.status = 'revoked' OR NEW.status <> 'revoked' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid report entitlement transition';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER report_entitlements_update
  BEFORE UPDATE ON report_entitlements
  FOR EACH ROW EXECUTE FUNCTION enforce_report_entitlement_update();
