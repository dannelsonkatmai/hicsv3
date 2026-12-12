/*
# Block tenant_id forgery on self-created profile rows

1. Problem
- The `guard_sensitive_profiles` trigger blocked self-assigned roles on
  INSERT but not self-assigned `tenant_id`. A user whose profile row was
  missing could insert a new one pointing at another organization's tenant
  id, which would make `current_tenant_id()` resolve to that organization
  and expose its data.

2. Modified Tables
- `profiles` (trigger function replaced; no schema or data change).

3. Security
- Self-inserts (row id = caller id) may no longer set `tenant_id`. The
  normal path creates the row with a null tenant via the `handle_new_user`
  trigger, so legitimate inserts are unaffected. Organization membership is
  still granted exclusively through the setup/join-organization functions,
  which run with the service role and are exempt from the guard.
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
    -- A user creating their own profile row may not self-assign a role or
    -- claim membership of an organization.
    IF NEW.id = auth.uid() AND NEW.platform_role IS DISTINCT FROM 'responder' THEN
      RAISE EXCEPTION 'platform_role cannot be set on a self-created profile';
    END IF;
    IF NEW.id = auth.uid() AND NEW.tenant_id IS NOT NULL THEN
      RAISE EXCEPTION 'tenant_id cannot be set on a self-created profile';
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
