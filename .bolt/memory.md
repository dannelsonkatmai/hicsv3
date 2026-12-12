# Project memory

## Product intent & audience

- Vite + React incident-management web app implementing ICS/HICS forms (HICS 202, 203, resource requests, cost analysis) backed by Supabase (auth + data).
- Offline-capable PWA: app assets cached for offline use; interacts with network-dependent flows like login.
- Audience includes U.S. users across time zones; local-vs-UTC time correctness matters, especially evening use.
- Workspace has an Overview tab and a JAS/IRG tab; both display a shared Job Action Sheet (JAS) checklist per position (e.g., `jas:IC`), persisted as `jas_progress` rows.
- IAP tab supports two approval paths: step-by-step "IC Approve" and one-click "Approve & Assemble". Attached forms can be Draft or Approved; the assigned Incident Commander is defined via HIMT-tab org-chart assignment (position code `IC`).
- Status boards (incl. bed board) feed SitRep metrics; SitReps snapshot metrics at creation time.
- Labor pool supports check-in/check-out of personnel per incident; duplicate check-ins allowed only with explicit warning + confirm.
- Patient tracking module includes Patient Tracking, Evacuation count-entry panels, Casualty Count and Family Reunification notes; contains PHI-sensitive free-text notes.
- Form Defaults page manages template-column rows with per-tab editors, inline editing, and save/delete.
- Plans area includes an EOP & Plan Library editor and a Plan Builder with a publish step; plan documents carry effective and next-review dates.
- Exercises & Drills page tracks scheduled exercises with status (e.g., Planned/Completed/Cancelled); shared query feeds both an upcoming list and an all-exercises view.

## Brand personality & voice

- Errors and technical messages are translated into plain, friendly language with clear next steps.
- Validation and approval-guard messages name the specific blocker or field (e.g., occupied vs. staffed beds, assigned chief name, count of forms needing approval, the person already checked in, count of invalid email/phone cells, the two conflicting dates, count of overdue exercises).

## Visual design & UX direction

- Login screen surfaces recoverable network failures via an explanatory message plus a "Reload app and retry" button that clears cached service-worker assets and reloads.
- Form date/time fields are prefilled with the device's local date and time, not server UTC.
- Validation happens at the shared status-board editor on save, with red inline messages naming the exact offending field.
- Approval UI hints must be accurate to behavior: don't promise automatic actions; point users to the correct tab.
- Approved forms are read-only; editing requires an explicit "Reopen to edit" action that clears the approval stamp.
- Soft/confirmable warnings pattern: yellow inline warning naming specifics, submit button relabels for explicit confirm, warning clears on input change; reserve hard errors for invalid data.
- Edit/delete affordances follow the BoardsTab row pattern: per-row buttons; shared form opens pre-filled preserving original recorded time (keep row id so modal updates, not duplicates).
- Form Defaults: invalid email/phone cells get red highlighting + per-cell message; Save disabled with red banner counting invalid entries; blanks allowed; unsaved-changes guard triggers a "Leave without saving?" confirm.
- Plan date validation: red message naming both dates, Save/Publish disabled until fixed (hard error).
- Exercises page: past-due non-completed exercises get a red "Overdue" badge next to status, red date text, and a yellow banner counting overdue items; upcoming list sorted soonest-first (soonest exercise first), not newest-first.

## Decisions, constraints & rationale

- Supabase is the auth/data backend; verified reachable server-side — "Failed to fetch" at login is browser-side (stale service worker cache, blocked preview connection, or extensions).
- All date/time handling is local-time based via shared utils (`todayLocal`, `localTime`, `isoToLocalDateTimeInput`, `localDateTimeToISO`); DB columns avoid UTC-based defaults.
- JAS checklist state lives in `jas_progress` rows keyed by incident + position; both tabs use one shared hook unioning legacy duplicate rows.
- IAP approval must not auto-approve attached Draft forms: both paths verify all attached forms are Approved and refuse with a count otherwise; IC-approval restricted to the HIMT-assigned Incident Commander by exact name match.
- Finance threshold guard ($10,000) enforced in the Resources Approve flow: requires HIMT-assigned Finance/Administration Section Chief (name match); no chief → blocked with pointer to HIMT tab. Legacy over-threshold approved request (pre-guard) may need resetting to "submitted".
- Form approval stamping is server-side via Postgres trigger (`approved_by`/`approved_at` into form `data` on UPDATE); approved forms edit-locked at DB level. Known gap: stale tabs get a raw refusal until reload.
- Status-board editor validates on save: negative counts rejected; bed math validated (Occupied ≤ Staffed, Occupied + Available ≤ Staffed). Existing bad rows need manual correction.
- Labor-pool duplicate check-in: client-side name match (case/whitespace-insensitive, excluding released entries); yellow warning + confirm; client-side only.
- PHI privacy check runs on save/edit for tracking/evacuation/casualty/reunification entries; flags name-shaped text, tuned to avoid false positives; applies only to new saves — stored PHI cleaned manually. Patient-tracking tables already permit member updates/deletes.
- Form Defaults batched saves/deletes into single requests (was per-row, slow, deleted rows could reappear); unsaved-changes guard uses React Router `useBlocker` with `createBrowserRouter`/`RouterProvider` app root.
- Plan documents: next-review earlier than effective is blocked as hard validation in both editors; two legacy rows left for the user to fix.
- Exercises: overdue detection is derived client-side (scheduled date passed + status not Completed/Cancelled); shared query reused, with the upcoming list explicitly re-sorted soonest-first since the base sort is newest-first. Cancelled exercises deliberately never flagged overdue.
- Authentication required for app access; auth secrets live in secure storage/environment — never committed or hardcoded (including demo/temporary values).

## Open questions & assumptions

- Assumption: timezone fixes complete but not manually confirmed in a browser (e.g., evening HICS 202). If wrong times persist, suspect stale offline app copy; clear via "Reload app and retry."
- Unverified: offline handling for networked flows beyond login (data sync, session refresh).
- Name-based matching (IC/Finance approvals, labor-pool duplicates) is fragile; consider user-ID or personnel-directory matching.
- Open: whether client-side guards (status-board validation, duplicate check, PHI check, plan dates, exercise overdue) should be enforced server-side to prevent bypass via stale/offline replays or direct writes.
- Open: whether cancelled exercises should be tracked or flagged in some way (currently excluded from overdue logic).
- Unverified: patient-tracking edit/delete buttons and PHI name-pattern check not yet click-tested; existing stored PHI rows need manual cleanup.