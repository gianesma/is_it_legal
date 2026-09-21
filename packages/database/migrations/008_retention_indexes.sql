-- Retention support indexes (forward-only; migrations 001-007 are not modified).
-- Targeted scans only: the terminal-job sweep filters by status and finished_at, and the
-- counter sweep scans expired windows; neither touches queued/running rows or other columns.
CREATE INDEX scan_jobs_retention_terminal_idx ON scan_jobs (finished_at)
  WHERE status IN ('completed', 'partial', 'failed');
CREATE INDEX scan_quota_counters_retention_idx ON scan_quota_counters (window_start);
