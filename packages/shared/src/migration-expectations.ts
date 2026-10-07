/**
 * Expected PostgreSQL migrations: name and SHA-256 checksum of every packaged SQL file,
 * used by the web readiness probe (which cannot read the filesystem) and guarded against
 * drift by a database-package test that compares this snapshot with loadMigrations().
 * A new forward-only migration must be added here together with its SQL file.
 */
export const MIGRATION_EXPECTATIONS = Object.freeze([
  {
    name: "001_scan_jobs.sql",
    checksum: "10654db01b511e93dc7a3c29ffd978d9e2413e0039efe9b0a9934b2729dfa3ae",
  },
  {
    name: "002_monotone_transitions.sql",
    checksum: "66a3d42beb33c7407bd55470bf78738afa493cba36139dbea634e8351cf8d80c",
  },
  {
    name: "003_client_scope.sql",
    checksum: "6072fb7c5c8aa4bfa6f5324e325c41b05b032cce37ce3f61037b7c817e586bc7",
  },
  {
    name: "004_consent_catalog.sql",
    checksum: "7e817e7825f2eb1079a66c39bd23e0d2249c9f79fde0d52edd77d8fef44edc35",
  },
  {
    name: "005_business_catalog.sql",
    checksum: "4407560a67f6047f376ab0fbecad219c7e82f295cbbde1a4a70bfad5245e29f9",
  },
  {
    name: "006_contact_form_catalog.sql",
    checksum: "f7ead1b732420f15cea634529f725b82d108bb8e9c8c7a91314e6d23aceb8bbb",
  },
  {
    name: "007_scan_quota_counters.sql",
    checksum: "149f99aa46418ca7d8c18a4f1ca2f57b6fa9b406ff16257aca10213c377483ec",
  },
  {
    name: "008_retention_indexes.sql",
    checksum: "539ed51868fbcc829c8b85f542790074e78a9c3501a7fca0b606cbeb319d4fb8",
  },
  {
    name: "009_origin_leases.sql",
    checksum: "69c88ad45c66f35f47ada129e022cd332b2627ad7a4a9715d9ddebe437a060e0",
  },
  {
    name: "010_accounts.sql",
    checksum: "3e346ed470d009575f166af17c85595c96340a612b038c0def521906df013be6",
  },
  {
    name: "011_authentication.sql",
    checksum: "35e5c78adfb2fb2bf388ed158dec667220320968c71b01be3827d509f541ab50",
  },
  {
    name: "012_report_entitlements.sql",
    checksum: "a8cdda949554275a36959469835d046a7cff653b8dd4d02b65a67d5461e248f9",
  },
  {
    name: "013_checkout_intents_and_webhook_inbox.sql",
    checksum: "35cd0efbc4a60630685468e3ecd47e3385c56f2927eec0181a4e0362fa182037",
  },
] as const);
