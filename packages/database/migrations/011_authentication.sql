-- Passwordless authentication and sessions (forward-only; migrations 001-010 are not modified).
--
-- These four tables are the schema the pinned Better Auth version declares and queries: the table
-- and column names are its own -- camelCase columns are quoted exactly as the library writes them
-- -- and none of them may be renamed independently of that version. An auth_ prefix keeps them in
-- their own namespace, unable to collide with a scan, quota, lease or account object.
--
-- Personal data: auth_users.email and auth_verifications.identifier hold an email address that is
-- kept for authentication only. It is never copied into scan_jobs, a report, a log line or payment
-- metadata, and no object here references a scan. The one-time code is stored hashed (SHA-256,
-- base64url) together with its attempt counter, never in clear text; a session token is stored as
-- an opaque random value, because it is a bearer credential the server must be able to revoke.
--
-- Every cascade below stays inside this namespace: deleting an authentication user removes its own
-- credentials and its own sessions. No foreign key here reaches accounts, account_identities,
-- scan_jobs or a report, so an internal account and its scan history always survive the removal of
-- a credential, and deleting an authentication user never erases history.
CREATE TABLE auth_users (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  name text NOT NULL DEFAULT '',
  email text NOT NULL UNIQUE CHECK (email <> '' AND length(email) <= 254),
  "emailVerified" boolean NOT NULL DEFAULT false,
  image text,
  "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  "updatedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (isfinite("createdAt") AND isfinite("updatedAt"))
);

-- Session revocation is a row deletion: the token is unique, the expiry is enforced by the
-- library on every read, and an expired or revoked row is never a valid session again.
CREATE TABLE auth_sessions (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  token text NOT NULL UNIQUE CHECK (token <> '' AND length(token) <= 512),
  "expiresAt" timestamptz NOT NULL CHECK (isfinite("expiresAt")),
  "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  "updatedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- Optional and possibly empty: the library stores "" when no address or agent is available.
  "ipAddress" text,
  "userAgent" text,
  "userId" text NOT NULL REFERENCES auth_users (id) ON DELETE CASCADE,
  CHECK (isfinite("createdAt") AND isfinite("updatedAt"))
);

-- Provider accounts (credential or OAuth). The passwordless code flow does not create rows here,
-- but the library declares, reads and deletes from this model, so the table must exist and match.
CREATE TABLE auth_accounts (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  "accountId" text NOT NULL CHECK ("accountId" <> ''),
  "providerId" text NOT NULL CHECK ("providerId" <> ''),
  "userId" text NOT NULL REFERENCES auth_users (id) ON DELETE CASCADE,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  scope text,
  password text,
  "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  "updatedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (isfinite("createdAt") AND isfinite("updatedAt"))
);

-- One-time codes and other short-lived verification values. `identifier` embeds the address
-- (for example "sign-in-otp-<email>") and `value` holds "<hashed-code>:<attempts>": the code is
-- never recoverable from this table, and the attempt counter is what enforces the retry budget.
CREATE TABLE auth_verifications (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  identifier text NOT NULL CHECK (identifier <> '' AND length(identifier) <= 512),
  value text NOT NULL CHECK (value <> '' AND length(value) <= 512),
  "expiresAt" timestamptz NOT NULL CHECK (isfinite("expiresAt")),
  "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  "updatedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (isfinite("createdAt") AND isfinite("updatedAt"))
);

-- Session and account lookups by user, exactly as the pinned version declares them.
CREATE INDEX auth_sessions_user_idx ON auth_sessions ("userId");
CREATE INDEX auth_accounts_user_idx ON auth_accounts ("userId");

-- Deliberate deviation from the library's own (non-unique) declaration of this index. The pinned
-- version consumes a code by deleting a single matching row and re-creates the row when a code is
-- reissued, so it assumes at most one live verification per identifier. Making the index unique
-- enforces that invariant in the database: a second concurrent code for the same address can
-- never leave two valid codes behind, which is what single use requires.
CREATE UNIQUE INDEX auth_verifications_identifier_idx ON auth_verifications (identifier);
