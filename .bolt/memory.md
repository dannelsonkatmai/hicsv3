# Project memory

## Product intent & audience

- Vite + React incident-management web app implementing ICS/HICS forms (HICS 202, 203, resource requests, cost analysis) backed by Supabase (auth + data).
- Offline-capable PWA: app assets cached for offline use; interacts with network-dependent flows like login.
- Audience includes U.S. users across time zones; local-vs-UTC time correctness matters, especially evening use.
- Workspace has an Overview tab and a JAS/IRG tab; both display a shared Job Action Sheet (JAS) checklist per position (e.g., `jas:IC`), persisted as `jas_progress` rows.
- IAP tab supports two approval paths: step-by-step "IC Approve" and one-click "Approve & Assemble". Attached forms can be Draft or Approved; the assigned Incident Commander is defined via HIMT-tab org-chart assignment (position code `IC`).
- Status boards (incl. bed board) feed SitRep metrics; SitReps snapshot metrics at creation time.
- Labor pool supports check-in/check-out of personnel per incident; duplicate check-ins allowed only with explicit warning + confirm.
- Patient tracking module includes Patient Tracking and Evacuation count-entry panels plus Casualty Count and Family Reunification notes; contains PHI-sensitive free-text notes.

## Brand personality & voice

- Errors and technical messages are translated into plain, friendly language with clear next steps rather than raw browser/network errors.
- Validation and approval-guard messages name the specific blocker or field (e.g., occupied vs. staffed beds, assigned IC or Finance chief name, count of forms still needing approval, the person already checked in, the patient identifier pattern that tripped the privacy check).

## Visual design & UX direction

- Login screen surfaces recoverable network failures via an explanatory message plus a primary "Reload app and retry" button that clears cached service-worker assets and reloads.
- Form date/time fields are prefilled with the device's local date and time, not server UTC.
- Validation happens at the shared status-board editor on save, with red inline messages naming the exact offending field.
- Approval UI hints must be accurate to behavior: don't promise automatic actions; point users to the correct tab instead.
- Approved forms are read-only in the UI; editing requires an explicit "Reopen to edit" action that clears the approval stamp.
- Soft/confirmable warnings pattern: blocking-ish validations show a yellow inline warning naming the specifics; the submit button relabels (e.g., "Check In Anyway") so genuine repeats require explicit confirm; warning clears when the input changes. Reserve hard errors for invalid data.
- Edit/delete affordances follow the BoardsTab row pattern: per-row edit and remove buttons; editing opens the shared form pre-filled and preserves the row's original recorded time (keep the row id so the modal updates instead of duplicating).

## Decisions, constraints & rationale

- Supabase is the auth/data backend; verified reachable server-side — "Failed to fetch" at login is browser-side (stale service worker cache, blocked preview connection, or extensions).
- All date/time handling is local-time based via shared utils (`todayLocal`, `localTime`, `isoToLocalDateTimeInput`, `localDateTimeToISO`); DB columns avoid UTC-based defaults; forms stamp local date explicitly.
- JAS checklist state lives in `jas_progress` rows keyed by incident + position (DB uniqueness constraint); both tabs use one shared hook unioning checks across legacy duplicate rows.
- IAP approval must not auto-approve attached Draft forms: both paths verify every attached form is Approved and refuse with a count otherwise.
- IAP IC-approval restricted to the user matching the HIMT-assigned Incident Commander (position `IC`), matched by exact name; both paths enforce this.
- Finance threshold guard ($10,000) enforced in the Resources tab's Approve flow: at/above threshold requires the HIMT-assigned Finance/Administration Section Chief (name match); no chief assigned → blocked with pointer to HIMT tab.
- Known legacy data issue: one over-threshold request ($14,500) approved before the guard existed remains approved; may need resetting to "submitted".
- Form approval stamping is guaranteed server-side: Postgres trigger stamps `approved_by`/`approved_at` into the form's visible `data` on approval; fires only on UPDATE; legacy forms backfilled with ISO timestamps.
- Approved forms are edit-locked at the DB level with a message pointing to "Reopen to edit". Known gap: stale tabs get a raw refusal until reload.
- Status-board editor validates on save: negative counts rejected; bed math validated (Occupied ≤ Staffed, Occupied + Available ≤ Staffed). Invalid rows stopped at the editor; existing bad rows need manual correction (SitReps don't auto-update).
- Labor-pool duplicate check-in: client-side name match against the current incident's pool (case- and whitespace-insensitive, excluding released entries); yellow warning + "Check In Anyway"; client-side only.
- Patient-tracking privacy (PHI) check runs on save for tracking/evacuation entries and casualty/reunification notes, and also on edits. It flags name-shaped text (capitalized names, "Smith, John", honorifics like "Mr. Robert King", age/sex shorthand like "F/54" or "54 yo", MRNs, dates of birth), not just the literal phrase "patient name"; patterns tuned to avoid false positives on operational prose. The check applies only to new saves — previously stored PHI must be cleaned manually via edit/delete.
- Patient tracking DB tables already permit tenant-member updates and deletes; no schema change needed for edit/delete UI.
- Authentication required for app access; auth secrets live in secure storage/environment — never committed or hardcoded (including demo/temporary values).

## Open questions & assumptions

- Assumption: timezone fixes complete but not yet manually confirmed in a browser (e.g., fresh HICS 202 in the evening). If wrong times persist, suspect stale offline app copy; clear via "Reload app and retry."
- Not yet confirmed whether offline mode needs graceful handling for networked flows beyond login (data sync, session refresh).
- Name-based matching (IC, Finance/Admin chief approvals, labor-pool duplicate detection) is fragile (duplicates, renames); consider matching by user ID or personnel-directory link.
- Unresolved: whether to reset the legacy over-threshold approved resource request ($14,500) to "submitted".
- Unverified: approval guards and edit-lock under offline mode or concurrent approvals; stale-tab UX for lock refusals could be friendlier.
- Open: whether status-board validation, labor-pool duplicate check, and the PHI/privacy check should be enforced server-side so stale/offline replays or direct writes can't bypass client-side checks.
- Unverified: new patient-tracking edit/delete buttons and PHI name-pattern check not yet click-tested in preview; existing stored PHI (e.g., "Pt Mary Johnson" note) still needs manual cleanup.