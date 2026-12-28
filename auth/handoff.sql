CREATE TABLE lampblack_auth.handoff (
  challenge text PRIMARY KEY CHECK (challenge ~ '^[0-9a-f]{64}$'),
  oauth_state text NOT NULL UNIQUE,
  provider text NOT NULL CHECK (provider IN ('google', 'twitter', 'github')),
  session_id text UNIQUE REFERENCES lampblack_auth.session (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  consumed boolean NOT NULL DEFAULT false,
  CHECK (NOT consumed OR session_id IS NULL)
);
CREATE INDEX handoff_expiration_idx ON lampblack_auth.handoff (expires_at);
CREATE INDEX session_expiration_idx ON lampblack_auth.session ("expiresAt");
CREATE INDEX verification_expiration_idx ON lampblack_auth.verification ("expiresAt");
CREATE TABLE lampblack_auth.rate (
  route text NOT NULL,
  minute timestamptz NOT NULL,
  hits integer NOT NULL,
  PRIMARY KEY (route, minute)
);
CREATE UNIQUE INDEX account_provider_subject_idx ON lampblack_auth.account ("providerId", "accountId");

-- Neither provider credentials nor profile PII belong in these tables.
ALTER TABLE lampblack_auth.account ADD CONSTRAINT no_provider_secrets CHECK (
  "accessToken" IS NULL AND "refreshToken" IS NULL AND "idToken" IS NULL AND
  "accessTokenExpiresAt" IS NULL AND "refreshTokenExpiresAt" IS NULL AND scope IS NULL AND password IS NULL
);
ALTER TABLE lampblack_auth."user" ADD CONSTRAINT no_provider_profile CHECK (
  name = '' AND NOT "emailVerified" AND image IS NULL AND
  email ~ '^(google|twitter|github)-[0-9a-f]{64}@lampblack\.invalid$'
);
ALTER TABLE lampblack_auth.session ADD CONSTRAINT no_client_metadata CHECK ("ipAddress" IS NULL AND "userAgent" IS NULL);
REVOKE ALL ON SCHEMA lampblack_auth FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA lampblack_auth FROM PUBLIC;
