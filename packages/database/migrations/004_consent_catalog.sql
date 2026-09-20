-- Catalog 1.2.0 (additive consent baselines) is the new resolved default for requests
-- without an explicit version. Historical rows keep their persisted 1.0.0/1.1.0 values;
-- the CHECK only admits the new version for future jobs.
ALTER TABLE scan_jobs DROP CONSTRAINT scan_jobs_catalog_version_check;
ALTER TABLE scan_jobs ADD CONSTRAINT scan_jobs_catalog_version_check
  CHECK (catalog_version IN ('1.0.0', '1.1.0', '1.2.0'));
