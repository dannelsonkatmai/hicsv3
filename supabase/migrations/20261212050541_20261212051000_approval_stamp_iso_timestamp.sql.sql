/*
# Normalize approval timestamp format in form stamp trigger

1. Purpose
   Follow-up to the approval-lock migration: store the visible
   "Date/Time Approved" stamp as a standard ISO timestamp (what the app's
   date/time inputs and PDF renderer expect) instead of Postgres' text
   format, and re-normalize stamps on already-approved forms.

2. Changes
   - Replaces function `form_instances_approval_guard` — same lock behavior,
     same stamping behavior; only the timestamp serialization changes
     (ISO 8601 via jsonb timestamp cast instead of ::text).
   - No table, column, policy, or grant changes.
*/

CREATE OR REPLACE FUNCTION public.form_instances_approval_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  approver_name text;
BEGIN
  IF OLD.status IN ('approved', 'final')
     AND NEW.status = OLD.status
     AND (NEW.data IS DISTINCT FROM OLD.data OR NEW.version IS DISTINCT FROM OLD.version) THEN
    RAISE EXCEPTION 'This form is approved and locked. Use "Reopen to edit" to return it to draft before making changes.';
  END IF;

  IF NEW.status IN ('approved', 'final') THEN
    IF NEW.approved_at IS NULL THEN
      NEW.approved_at := now();
    END IF;
    IF NEW.approved_by IS NOT NULL THEN
      SELECT full_name INTO approver_name FROM public.profiles WHERE id = NEW.approved_by;
    END IF;
    IF coalesce(NEW.data ->> 'approved_by', '') = '' THEN
      NEW.data := jsonb_set(NEW.data, '{approved_by}', to_jsonb(coalesce(approver_name, '')));
    END IF;
    IF coalesce(NEW.data ->> 'approved_print_name', '') = '' THEN
      NEW.data := jsonb_set(NEW.data, '{approved_print_name}', to_jsonb(coalesce(approver_name, '')));
    END IF;
    IF coalesce(NEW.data ->> 'approval_datetime', '') = '' THEN
      NEW.data := jsonb_set(NEW.data, '{approval_datetime}', to_jsonb(NEW.approved_at));
    END IF;
    IF coalesce(NEW.data ->> 'approved_datetime', '') = '' THEN
      NEW.data := jsonb_set(NEW.data, '{approved_datetime}', to_jsonb(NEW.approved_at));
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.form_instances_approval_guard() FROM PUBLIC, anon, authenticated;
