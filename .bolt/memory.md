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
- Form Defaults page manages template-column rows (e.g., 59-row contact lists) with per-tab editors, inline editing, and save/delete.
- Plans area includes an EOP & Plan Library editor and a Plan Builder with a publish step; plan documents carry effective and next-review dates (e.g., QA Utility Annex, Water Disruption Annex rows).

## Brand personality & voice

- Errors and technical messages are translated into plain, friendly language with clear next steps rather than raw browser/network errors.
- Validation and approval-guard messages name the specific blocker or field (e.g., occupied vs. staffed beds, assigned IC or Finance chief name, count of forms still needing approval, the person already checked in, the patient identifier pattern that tripped the privacy check, count of invalid email/phone cells, the two conflicting dates).

## Visual design & UX direction

- Login screen surfaces recoverable network failures via an explanatory message plus a primary "Reload app and retry" button that clears cached service-worker assets and reloads.
- Form date/time fields are prefilled with the device's local date and time, not server UTC.
- Validation happens at the shared status-board editor on save, with red inline messages naming the exact offending field.
- Approval UI hints must be accurate to behavior: don't promise automatic actions; point users to the correct tab instead.
- Approved forms are read-only in the UI; editing requires an explicit "Reopen to edit" action that clears the approval stamp.
- Soft/confirmable warnings pattern: blocking-ish validations show a yellow inline warning naming the specifics; the submit button relabels so genuine repeats require explicit confirm; warning clears when the input changes. Reserve hard errors for invalid data.
- Edit/delete affordances follow the BoardsTab row pattern: per-row edit and remove buttons; editing opens the shared form pre-filled and preserves the row's original recorded time (keep the row id so the modal updates instead of duplicating).
- Form Defaults: invalid email/phone cells get red highlighting plus a per-cell message; Save disabled with a red banner counting invalid entries until fixed; blanks always allowed. Leaving the page (in-app nav or tab close/refresh) with unsaved changes triggers a "Leave without saving?" confirm.
- Plan date validation: red message naming both dates, Save/Publish disabled until fixed (hard error, not warning).

## Decisions, constraints & rationale

- Supabase is the auth/data backend; verified reachable server-side — "Failed to fetch" at login is browser-side (stale service worker cache, blocked preview connection, or extensions).
- All date/time handling is local-time based via shared utils (`todayLocal`, `localTime`, `isoToLocalDateTimeInput`, `localDateTimeToISO`); DB columns avoid UTC-based defaults.
- JAS checklist state lives in `jas_progress` rows keyed by incident + position; both tabs use one shared hook unioning checks across legacy duplicate rows.
- IAP approval must not auto-approve attached Draft forms: both paths verify every attached form is Approved and refuse with a count otherwise.
- IAP IC-approval restricted to the user matching the HIMT-assigned Incident Commander (position `IC`), matched by exact name.
- Finance threshold guard ($10,000) enforced in the Resources tab's Approve flow: requires HIMT-assigned Finance/Administration Section Chief (name match); no chief assigned → blocked with pointer to HIMT tab.
- Known legacy data issue: one over-threshold request ($14,500) approved before the guard existed remains approved; may need resetting to "submitted".
- Form approval stamping is server-side via Postgres trigger (`approved_by`/`approved_at` into form `data` on UPDATE); legacy forms backfilled with ISO timestamps.
- Approved forms are edit-locked at the DB level with a message pointing to "Reopen to edit". Known gap: stale tabs get a raw refusal until reload.
- Status-board editor validates on save: negative counts rejected; bed math validated (Occupied ≤ Staffed, Occupied + Available ≤ Staffed). Existing bad rows need manual correction (SitReps don't auto-update).
- Labor-pool duplicate check-in: client-side name match (case/whitespace-insensitive, excluding released entries); yellow warning + "Check In Anyway"; client-side only.
- PHI privacy check runs on save and edit for tracking/evacuation entries and casualty/reunification notes; flags name-shaped text (names, honorifics, age/sex shorthand, MRNs, DOBs), tuned to avoid false positives. Applies only to new saves — stored PHI must be cleaned manually.
- Patient-tracking DB tables already permit member updates/deletes; no schema change needed.
- Form Defaults rewritten to batch saves and deletes into single requests (was one request per row — slow and allowed deleted rows to reappear if the user left mid-save).
- Unsaved-changes guard on Form Defaults uses React Router's `useBlocker`; app root uses `createBrowserRouter`/`RouterProvider`, with pages as router config elements.
- Phone/email validation is inline on Form Defaults, client-side; blank cells always valid.
- Plan documents: next-review date earlier than effective date is now blocked as a hard validation in both the EOP & Plan Library editor and the Plan Builder publish step. Two legacy rows (Utility Failure Annex (QA), Water Disruption Annex (TEST)) still have the problem and are left untouched for the user to fix by editing their next-review dates.
- Authentication required for app access; auth secrets live in secure storage/environment — never committed or hardcoded (including demo/temporary values).

## Open questions & assumptions

- Assumption: timezone fixes complete but not yet manually confirmed in a browser (e.g., fresh HICS 202 in the evening). If wrong times persist, suspect stale offline app copy; clear via "Reload app and retry."
- Not yet confirmed whether offline mode needs graceful handling for networked flows beyond login (data sync, session refresh).
- Name-based matching (IC, Finance/Admin chief approvals, labor-pool duplicate detection) is fragile; consider matching by user ID or personnel-directory link.
- Unresolved: whether to reset the legacy over-threshold approved resource request ($14,500) to "submitted".
- Unverified: approval guards and edit-lock under offline mode or concurrent approvals; stale-tab UX for lock refusals could be friendlier.
- Open: whether status-board validation, labor-pool duplicate check, PHI/privacy check, and plan-date validation should be enforced server-side so stale/offline replays or direct writes can't bypass client-side checks.
- Unverified: patient-tracking edit/delete buttons and PHI name-pattern check not yet click-tested; existing stored …