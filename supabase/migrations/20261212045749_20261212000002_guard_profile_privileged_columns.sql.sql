/*
# Guard privileged profile columns against self-service escalation

1. Problem
- The `profiles_update_self` policy correctly scopes users to their own row,
  but row policies do not restrict columns. Through the data API a signed-in
  user could set their own `platform_role` (e.g. to `super_admin`),
  `tenant_id` (join another organization), or `is_active` (un-disable a
  disabled account) — the client UI never does this, but the browser is
  untrusted, so the database must block it.

2. Modified Tables
- `profiles` (new trigger only; no schema or data change).

3. Security
- Add trigger `guard_sensitive_profiles` running BEFORE INSERT OR UPDATE on
  `profiles`. For a request made under a signed-in user's session
  (`auth.uid() IS NOT NULL`):
  - Self-updates (row id = caller id) may not change `platform_role`,
    `tenant_id`, or `is_active`. Unchanged values pass, so ordinary saves
    (e.g. writing preferences with an upsert of the full row) are unaffected.
  - Self-inserts (row id = caller id) may not set `platform_role` to anything
    other than the default `responder`.
- Admin edits of other users (id = caller's? no: row id differs from the
  admin's own id) and server-side writes made with the service role
  (`auth.uid()` is null, e.g. the setup/join organization functions) are
  exempt, so existing admin and onboarding flows keep working.

4. Important Notes
- Pure server-side enforcement; no application code changes required.
- Idempotent: drops and recreates the function and trigger.
*/

CREATE OR REPLACE FUNCTION public.guard_sensitive_profiles()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Writes performed with the service role have no user session; onboarding
  -- and organization setup rely on them. Nothing to guard.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- A user creating their own profile row may not self-assign a role.
    IF NEW.id = auth.uid() AND NEW.platform_role IS DISTINCT FROM 'responder' THEN
      RAISE EXCEPTION 'platform_role cannot be set on a self-created profile';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: block self-service changes to privileged columns. Sending the
  -- same value back (as the app's upsert does) is allowed.
  IF NEW.id = auth.uid() THEN
    IF NEW.platform_role IS DISTINCT FROM OLD.platform_role THEN
      RAISE EXCEPTION 'platform_role cannot be changed through a self-update';
    END IF;
    IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      RAISE EXCEPTION 'tenant_id cannot be changed through a self-update';
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'is_active cannot be changed through a self-update';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_sensitive_profiles ON profiles;

CREATE TRIGGER guard_sensitive_profiles
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_sensitive_profiles();
