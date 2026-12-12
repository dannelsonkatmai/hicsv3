# Project memory

## Product intent & audience

- Vite + React incident-management web app implementing ICS/HICS forms (HICS 202, 203, resource requests, cost analysis) backed by Supabase (auth + data).
- Offline-capable PWA: app assets cached for offline use; interacts with network-dependent flows like login.
- Audience includes U.S. users across time zones (e.g., Alaska); correctness of local-vs-UTC times matters, especially for evening use.
- Workspace has an Overview tab and a JAS/IRG tab; both display a shared Job Action Sheet (JAS) checklist per position (e.g., `jas:IC`), persisted as `jas_progress` rows.
- IAP tab supports two approval paths: step-by-step "IC Approve" and one-click "Approve & Assemble". Attached forms can be Draft or Approved; the assigned Incident Commander is defined via HIMT-tab org-chart assignment (position code `IC`).
- Status boards (incl. bed board) feed SitRep metrics; SitReps snapshot metrics at creation time.

## Brand personality & voice

- Errors and technical messages are translated into plain, friendly language with clear next steps rather than raw browser/network errors.
- Validation and approval-guard messages name the specific blocker or field (e.g., "Occupied (24) can't be more than staffed beds (20)", assigned IC or Finance chief name, count of forms still needing approval).

## Visual design & UX direction

- Login screen surfaces recoverable network failures via an explanatory message plus a primary "Reload app and retry" button that clears cached service-worker assets and reloads.
- Form date/time fields are prefilled with the device's local date and time, not server UTC.
- Validation happens at the shared status-board editor on save, with red inline messages naming the exact offending field.
- Approval UI hints must be accurate to behavior: don't promise automatic actions; point users to the correct tab instead.
- Approved forms are read-only in the UI; editing requires an explicit "Reopen to edit" action that clears the approval stamp.

## Decisions, constraints & rationale

- Supabase is the auth/data backend; verified reachable server-side — "Failed to fetch" at login is browser-side (stale service worker cache, blocked preview connection, or extensions).
- All date/time handling is local-time based: shared utils helpers (`todayLocal`, `localTime`, `isoToLocalDateTimeInput`, `localDateTimeToISO`); "needed by" datetimes stored as exact instants and rendered in local time.
- Database date columns must not use UTC-based defaults (`DEFAULT CURRENT_DATE` removed); forms and auto-created rows stamp the user's local date explicitly.
- JAS checklist state lives in `jas_progress` rows keyed by incident + position (DB uniqueness constraint); both tabs use one shared hook unioning checks across legacy duplicate rows.
- IAP approval must not auto-approve attached Draft forms: both paths verify every attached form is Approved and refuse with a count otherwise.
- IAP IC-approval restricted to the user matching the HIMT-assigned Incident Commander (position `IC`), matched by exact name; both paths enforce this.
- Finance threshold guard ($10,000) enforced in the Resources tab's Approve flow: at/above threshold requires the HIMT-assigned Finance/Administration Section Chief (name match); no chief assigned → blocked with pointer to HIMT tab.
- Known legacy data issue: one over-threshold request ($14,500) approved before the guard existed remains approved; may need resetting to "submitted".
- Form approval stamping is guaranteed server-side: Postgres trigger stamps `approved_by`/`approved_at` into the form's visible `data` on approval. Client-side helpers kept but fixed to overwrite blank fields. Trigger fires only on UPDATE; bulk backfills required temporarily disabling it; legacy forms backfilled with ISO timestamps.
- Approved forms are edit-locked at the DB level: updates changing `data` of an approved form are refused with a message pointing to "Reopen to edit". Known gap: stale tabs get a raw refusal until reload.
- **Status-board editor (bed board and shared boards) validates on save**: negative counts rejected (message names the field); bed math validated — Occupied ≤ Staffed, and Occupied + Available ≤ Staffed — so bad totals can't flow into board totals or the SitRep. Invalid rows are stopped at the editor; existing bad rows must be manually corrected (SitReps don't auto-update).
- Authentication required for app access; auth secrets live in secure storage/environment — never committed or hardcoded (including demo/temporary values).

## Open questions & assumptions

- Assumption: timezone fixes complete (verified in code and DB) but not yet manually confirmed in a browser (e.g., fresh HICS 202 in the evening). If wrong times persist, suspect stale offline app copy; clear via "Reload app and retry."
- Not yet confirmed whether offline mode needs graceful handling for networked flows beyond login (data sync, session refresh).
- Name-based matching for approval guards (IC, Finance/Admin Section Chief) is fragile (duplicates, renames); consider matching by user ID or personnel-directory link.
- Unresolved: whether to reset the legacy over-threshold approved resource request ($14,500) to "submitted" for proper sign-off.
- Unverified: approval guards and edit-lock under offline mode or concurrent approvals; stale-tab UX for lock refusals could be friendlier.
- Open: whether status-board validation should also be enforced server-side (currently client-side only at the editor) so stale/offline replays or direct writes can't insert invalid counts.