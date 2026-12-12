/*
# Lock approved forms and stamp their visible approval fields

1. Purpose
   Approving a form (for example HICS 202) set the hidden approval columns but
   left the VISIBLE "Approved By" and "Date/Time Approved" fields inside the
   form content blank, and an approved form could still have its content
   edited and saved afterward. This migration makes the database the
   guarantee, so the behavior cannot depend on which screen saved the row.

2. Changes (table: form_instances)
   - New BEFORE UPDATE trigger `form_instances_approval_guard`:
     a) Lock: if a row is already 'approved' or 'final' and an update keeps
        that status but changes `data` or `version`, the update is rejected
        with a plain-language error. Reopening to draft/in_review is still
        allowed (status change bypasses the lock).
     b) Stamp: when a row moves to 'approved'/'final', the trigger writes the
        approver's name (looked up from profiles via approved_by) and the
        approval timestamp into the form content fields `approved_by` and
        `approval_datetime` if they are missing or blank — so the on-screen
        form and the exported PDF always show who approved it and when.
     c) If approved_at was not supplied by the client, it defaults to now().

3. Security
   - The trigger function is SECURITY DEFINER with a pinned search_path so it
     can read the approver's name from profiles regardless of who saves.
   - EXECUTE is revoked from PUBLIC/anon; the function is only reachable as a
     trigger, never as a callable RPC.

4. Notes
   - No columns are added or dropped; no data is destroyed.
   - Existing approved rows with blank visible stamps are backfilled once by
     a separate UPDATE so old forms display correctly too.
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
  -- (a) Content lock: an approved form cannot change content or version
  -- unless the update also moves it out of the approved state (reopen).
  IF OLD.status IN ('approved', 'final')
     AND NEW.status = OLD.status
     AND (NEW.data IS DISTINCT FROM OLD.data OR NEW.version IS DISTINCT FROM OLD.version) THEN
    RAISE EXCEPTION 'This form is approved and locked. Use "Reopen to edit" to return it to draft before making changes.';
  END IF;

  -- (b)+(c) Stamp visible approval fields when the form becomes approved.
  IF NEW.status IN ('approved', 'final') THEN
    IF NEW.approved_at IS NULL THEN
      NEW.approved_at := now();
    END IF;
    IF NEW.approved_by IS NOT NULL THEN
      SELECT full_name INTO approver_name FROM public.profiles WHERE id = NEW.approved_by;
    END IF;
    IF coalesce(NEW.data ->> 'approved_by', '') = ''
       OR coalesce(NEW.data ->> 'approved_print_name', '') = '' THEN
      IF coalesce(NEW.data ->> 'approved_by', '') = '' THEN
        NEW.data := jsonb_set(NEW.data, '{approved_by}', to_jsonb(coalesce(approver_name, '')));
      END IF;
      IF coalesce(NEW.data ->> 'approved_print_name', '') = '' THEN
        NEW.data := jsonb_set(NEW.data, '{approved_print_name}', to_jsonb(coalesce(approver_name, '')));
      END IF;
    END IF;
    IF coalesce(NEW.data ->> 'approval_datetime', '') = '' THEN
      NEW.data := jsonb_set(NEW.data, '{approval_datetime}', to_jsonb(NEW.approved_at::text));
    END IF;
    IF coalesce(NEW.data ->> 'approved_datetime', '') = '' THEN
      NEW.data := jsonb_set(NEW.data, '{approved_datetime}', to_jsonb(NEW.approved_at::text));
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.form_instances_approval_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS form_instances_approval_guard ON form_instances;
CREATE TRIGGER form_instances_approval_guard
BEFORE UPDATE ON form_instances
FOR EACH ROW EXECUTE FUNCTION public.form_instances_approval_guard();

-- One-time backfill so previously approved forms show their approval.
UPDATE form_instances fi
SET approved_at = coalesce(fi.approved_at, fi.updated_at)
WHERE fi.status IN ('approved', 'final');
