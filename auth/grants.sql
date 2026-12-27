-- Run as migration owner after roles exist. Runtime roles must not own the objects.
REVOKE ALL ON ALL TABLES IN SCHEMA lampblack_auth FROM lampblack_auth_runtime, lampblack_auth_cleanup;
ALTER DEFAULT PRIVILEGES IN SCHEMA lampblack_auth REVOKE ALL ON TABLES FROM lampblack_auth_runtime, lampblack_auth_cleanup;
GRANT USAGE ON SCHEMA lampblack_auth TO lampblack_auth_runtime, lampblack_auth_cleanup;
GRANT SELECT, INSERT ON lampblack_auth."user" TO lampblack_auth_runtime;
GRANT SELECT, INSERT, UPDATE ON lampblack_auth.account TO lampblack_auth_runtime;
GRANT SELECT, INSERT, DELETE ON lampblack_auth.session, lampblack_auth.verification TO lampblack_auth_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON lampblack_auth.handoff, lampblack_auth.rate, lampblack_auth."rateLimit" TO lampblack_auth_runtime;
GRANT SELECT (id), DELETE ON lampblack_auth."user" TO lampblack_auth_cleanup;

-- No runtime grants on future tables unless a reviewed migration grants them.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname IN ('lampblack_auth_runtime', 'lampblack_auth_cleanup')
      AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication)
  ) OR EXISTS (
    SELECT 1 FROM pg_roles r JOIN pg_auth_members m ON m.member = r.oid
    WHERE r.rolname IN ('lampblack_auth_runtime', 'lampblack_auth_cleanup')
  ) THEN
    RAISE EXCEPTION 'Auth runtime roles must be unprivileged and have no role memberships';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname IN ('anon', 'anonymous', 'authenticated', 'authenticator')
      AND has_schema_privilege(oid, 'lampblack_auth', 'USAGE')
  ) THEN
    RAISE EXCEPTION 'Data API roles must not have access to lampblack_auth';
  END IF;
END $$;
