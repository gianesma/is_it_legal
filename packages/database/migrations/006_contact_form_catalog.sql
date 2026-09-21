-- Catalog 1.4.0 (additive contact-form baselines) is the new resolved default for requests
-- without an explicit version. Forward-only: historical rows keep their persisted values
-- and migrations 001-005 are not modified; the CHECK only admits the new version.
ALTER TABLE scan_jobs DROP CONSTRAINT scan_jobs_catalog_version_check;
ALTER TABLE scan_jobs ADD CONSTRAINT scan_jobs_catalog_version_check
  CHECK (catalog_version IN ('1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0'));
