-- Checkout intents and the provider webhook inbox (forward-only; migrations 001-012 are not
-- modified). Two provider-neutral structures, and nothing else: a purchase attempt written before
-- any provider is called, and a durable deduplication record for the notifications that arrive.
--
-- Neither table stores a payload. The inbox keeps an event identifier, an allowlisted event type,
-- two instants, the SHA-256 of the raw body it verified and a sanitized outcome — no body, no
-- address, no name, no tax or payment detail, no IP, no custom data, no provider error. The intent
-- keeps three opaque identifiers, the canonical product, the provider, the identifier the provider
-- assigned to the transaction and a sanitized failure code — no price, no currency from a client,
-- no email, no provider response.
--
-- Both are deliberately RESTRICT towards accounts and scans and neither cascades: deleting an
-- account or a scan can neither erase nor silently orphan a purchase attempt. The retention sweep
-- therefore removes the intents of a scan explicitly, in the same transaction and before the scan
-- itself, and skips a scan whose intent could still become a payment (see `deletableJob` in
-- src/retention.ts).

CREATE TABLE checkout_intents (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  account_id text NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
  scan_id text NOT NULL REFERENCES scan_jobs (id) ON DELETE RESTRICT,
  -- The catalogue of this build holds exactly one product; pinning it here means no row can ever
  -- describe a purchase this code cannot validate against its own configuration.
  product_code text NOT NULL CHECK (product_code = 'full_report_single_v1'),
  provider text NOT NULL CHECK (provider IN ('paddle')),
  status text NOT NULL CHECK (
    status IN ('pending', 'creating', 'ready', 'completed', 'failed', 'expired')),
  provider_transaction_id text CHECK (provider_transaction_id ~ '^txn_[a-z0-9]{26}$'),
  error_code text CHECK (error_code ~ '^[a-z0-9_]{1,40}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  CHECK (isfinite(created_at) AND isfinite(updated_at) AND isfinite(expires_at)),
  CHECK (updated_at >= created_at AND expires_at > created_at),
  -- Only the two states that hold a provider answer carry a transaction identifier, and every
  -- identifier is tied to exactly one of them. A `ready` row without one would be unreachable to
  -- the notification that grants, and a `pending`/`creating` row with one would be access granted
  -- from a transaction the client never paid for.
  CHECK ((provider_transaction_id IS NULL) = (status NOT IN ('ready', 'completed'))),
  -- A failure reason exists exactly while the row is failed.
  CHECK ((error_code IS NULL) = (status <> 'failed'))
);

-- One reusable intent per account, scan and product: a repeated click, a concurrent request and a
-- retried purchase all address this same row, so no second attempt can be started for a report
-- that already has one in flight or already paid.
CREATE UNIQUE INDEX checkout_intents_reuse_idx
  ON checkout_intents (account_id, scan_id, product_code);

-- A provider transaction is unique when present: no two intents can ever claim the same payment,
-- and the notification path looks the intent up through this index.
CREATE UNIQUE INDEX checkout_intents_transaction_idx
  ON checkout_intents (provider, provider_transaction_id)
  WHERE provider_transaction_id IS NOT NULL;

-- Serves the retention sweep, which selects the intents of the scans it is about to delete.
CREATE INDEX checkout_intents_scan_idx ON checkout_intents (scan_id);

-- An intent is valid only for the account that owns the scan. As in 012 this is not expressible as
-- a foreign key, so an INSERT trigger enforces it; the check needs no extra lock because
-- `scan_jobs.account_id` is written exactly once, by the claim carved out in migration 010.
CREATE FUNCTION enforce_checkout_intent_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  owner_id text;
BEGIN
  SELECT account_id INTO owner_id FROM scan_jobs WHERE id = NEW.scan_id;
  IF owner_id IS DISTINCT FROM NEW.account_id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid checkout intent ownership';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER checkout_intents_owner
  BEFORE INSERT ON checkout_intents
  FOR EACH ROW EXECUTE FUNCTION enforce_checkout_intent_owner();

-- The row's identity is immutable and its life is a small, closed machine, so a write bug or an
-- operator statement can never turn one attempt into another or resurrect a finished one:
--
--   pending  -> creating | expired | failed      (the attempt starts, or its window closes)
--   creating -> ready | failed                   (the provider answered, or it did not)
--   ready    -> completed | failed | expired     (granted, or reconciled away)
--   failed   -> creating | expired               (a refused attempt may be retried; an ambiguous
--                                                 one only after an operator reconciled it)
--   expired  -> creating                         (a closed window may be attempted again)
--   completed -> (terminal: the entitlement is the outcome)
--
-- `provider_transaction_id` is written at most once, from NULL, and never changed or cleared, and
-- an error code is never overwritten, only cleared while a row leaves `failed`.
CREATE FUNCTION enforce_checkout_intent_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.account_id IS DISTINCT FROM OLD.account_id
     OR NEW.scan_id IS DISTINCT FROM OLD.scan_id
     OR NEW.product_code IS DISTINCT FROM OLD.product_code
     OR NEW.provider IS DISTINCT FROM OLD.provider
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid checkout intent update';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'pending' AND NEW.status IN ('creating', 'expired', 'failed'))
      OR (OLD.status = 'creating' AND NEW.status IN ('ready', 'failed'))
      OR (OLD.status = 'ready' AND NEW.status IN ('completed', 'failed', 'expired'))
      OR (OLD.status = 'failed' AND NEW.status = 'creating' AND OLD.error_code = 'provider_rejected')
      OR (OLD.status = 'failed' AND NEW.status = 'expired')
      OR (OLD.status = 'expired' AND NEW.status = 'creating')
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid checkout intent transition';
    END IF;
  END IF;
  IF NEW.provider_transaction_id IS DISTINCT FROM OLD.provider_transaction_id
     AND OLD.provider_transaction_id IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid checkout intent transaction';
  END IF;
  IF NEW.error_code IS DISTINCT FROM OLD.error_code
     AND NOT (OLD.error_code IS NULL
              OR (NEW.error_code IS NULL AND NEW.status IN ('creating', 'expired'))) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid checkout intent error';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER checkout_intents_update
  BEFORE UPDATE ON checkout_intents
  FOR EACH ROW EXECUTE FUNCTION enforce_checkout_intent_update();

-- The inbox of verified notifications. Keyed by provider and event identifier, which is the whole
-- idempotency mechanism: a replayed event finds its own row instead of being processed twice. The
-- whole row — deduplication, decision and outcome — is written inside the one transaction that
-- processes the event, so a failure leaves no trace at all and the provider's retry starts from
-- nothing, while a committed row is permanent evidence that this exact event was already handled.
--
-- `processed` means the event was acted on (a grant was written, or was already there) and
-- `ignored` means it was understood and deliberately changed nothing. Both are final: the row is
-- append-only, so no later statement can rewrite what this build concluded about an event.
CREATE TABLE paddle_webhook_events (
  provider text NOT NULL CHECK (provider = 'paddle'),
  event_id text NOT NULL CHECK (event_id ~ '^evt_[a-z0-9]{26}$'),
  -- Format only: whether a type is acted on is a decision of the application, not of the schema,
  -- so a provider that introduces a new event type is recorded rather than rejected.
  event_type text NOT NULL CHECK (event_type ~ '^[a-z][a-z0-9._]{0,63}$'),
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  payload_sha256 text NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL CHECK (status IN ('processed', 'ignored')),
  processed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  result_code text NOT NULL CHECK (result_code ~ '^[a-z0-9_]{1,40}$'),
  PRIMARY KEY (provider, event_id),
  CHECK (isfinite(occurred_at) AND isfinite(received_at) AND isfinite(processed_at)),
  CHECK (processed_at >= received_at)
);

-- An event's identity, body digest, arrival instant and conclusion are evidence, not data: they
-- are written once, in the transaction that decided them, and are never updated or deleted by this
-- build. A notification that must change something later is a different event, not a rewrite.
CREATE FUNCTION reject_paddle_webhook_event_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Webhook events are immutable';
END;
$$;

CREATE TRIGGER paddle_webhook_events_update
  BEFORE UPDATE ON paddle_webhook_events
  FOR EACH ROW EXECUTE FUNCTION reject_paddle_webhook_event_update();
