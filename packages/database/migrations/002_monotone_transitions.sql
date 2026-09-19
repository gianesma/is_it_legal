-- Integrity against accidental direct SQL updates; application roles cannot disable triggers.
CREATE FUNCTION enforce_scan_job_transition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  phases constant text[] := ARRAY['waiting', 'validating_target', 'collecting_evidence', 'evaluating', 'finalizing', 'completed'];
  before_phase integer := array_position(phases, OLD.phase);
  after_phase integer := array_position(phases, NEW.phase);
BEGIN
  IF OLD.status IN ('completed', 'partial', 'failed') OR
     NEW.id IS DISTINCT FROM OLD.id OR NEW.request IS DISTINCT FROM OLD.request OR
     NEW.request_fingerprint IS DISTINCT FROM OLD.request_fingerprint OR
     NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key OR
     NEW.catalog_version IS DISTINCT FROM OLD.catalog_version OR NEW.created_at IS DISTINCT FROM OLD.created_at OR
     NEW.updated_at < OLD.updated_at OR after_phase < before_phase OR after_phase > before_phase + 1 OR
     (OLD.started_at IS NOT NULL AND NEW.started_at IS DISTINCT FROM OLD.started_at) OR
     (OLD.status = 'running' AND NEW.status = 'queued') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid scan job transition';
  END IF;
  IF NEW.ownership_token IS DISTINCT FROM OLD.ownership_token AND NEW.status = 'running' THEN
    IF NEW.attempt <> OLD.attempt + 1 OR
       (OLD.status = 'running' AND OLD.lease_expires_at > clock_timestamp()) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid scan job acquisition';
    END IF;
  ELSIF NEW.attempt <> OLD.attempt THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid scan job attempt';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER scan_job_transition BEFORE UPDATE ON scan_jobs
FOR EACH ROW EXECUTE FUNCTION enforce_scan_job_transition();
