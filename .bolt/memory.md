# Project memory

## Product intent & audience

- Vite + React incident-management web app implementing ICS/HICS forms (HICS 202, 203, resource requests, cost analysis) backed by Supabase (auth + data).
- Offline-capable PWA: app assets cached for offline use; interacts with network-dependent flows like login.
- Audience includes U.S. users across time zones (e.g., Alaska); correctness of local-vs-UTC times matters, especially for evening use.
- Workspace has an Overview tab and a JAS/IRG tab; both display a shared Job Action Sheet (JAS) checklist per position (e.g., `jas:IC`), persisted as `jas_progress` rows.
- IAP tab supports two approval paths: step-by-step "IC Approve" and one-click "Approve & Assemble". Attached forms can be Draft or Approved; the assigned Incident Commander is defined via HIMT-tab org-chart assignment (position code `IC`).

## Brand personality & voice

- Errors and technical messages are translated into plain, friendly language with clear next steps rather than raw browser/network errors.
- Approval-guard messages name the specific blocker (e.g., assigned IC or Finance/Admin Section Chief name, count of forms still needing approval, or what the current user is signed in as).

## Visual design & UX direction

- Login screen surfaces recoverable network failures via an explanatory message plus a primary "Reload app and retry" button that clears cached service-worker assets and reloads.
- Form date/time fields are prefilled with the device's local date and time, not server UTC.
- Approval UI hints must be accurate to behavior: don't promise automatic actions the app doesn't perform; point users to the correct tab instead.
- Approved forms are read-only in the UI; editing requires an explicit "Reopen to edit" action that clears the approval stamp.

## Decisions, constraints & rationale

- Supabase is the auth/data backend; verified reachable server-side — "Failed to fetch" at login is browser-side (stale service worker cache, blocked preview connection, or extensions).
- All date/time handling is local-time based: shared utils helpers (`todayLocal`, `localTime`, `isoToLocalDateTimeInput`, `localDateTimeToISO`) convert with the user's timezone offset; "needed by" datetimes are stored as exact instants and rendered back in local time.
- Database date columns must not use UTC-based defaults (`DEFAULT CURRENT_DATE` was removed); forms and auto-created rows stamp the user's local date explicitly.
- JAS checklist state lives in `jas_progress` rows keyed by incident + position, with a DB uniqueness constraint on that key. Both tabs use one shared hook that unions checks across legacy duplicate rows — resilient to offline-queue replays.
- IAP approval must not auto-approve attached Draft forms: both approval paths verify every attached form is Approved and refuse with a count otherwise.
- IAP IC-approval is restricted to the user matching the Incident Commander assigned in the HIMT tab (position `IC`); both paths enforce this. Matching is currently by exact name.
- **Finance threshold guard ($10,000) is now enforced in the Resources tab's Approve flow.** Previously it only checked role permission; the "Finance sign-off" tag was display-only. Now requests at/above the threshold can only be approved by the Finance/Administration Section Chief assigned in the HIMT org chart, matched by name (same pattern as the IAP IC guard). No Finance chief assigned → approval blocked with a pointer to the HIMT tab. Sub-threshold requests approve as before.
- Known legacy data issue: at least one over-threshold request ($14,500) was approved before the guard existed and remains approved; may need resetting to "submitted" for proper sign-off.
- **Form approval stamping is guaranteed server-side.** A Postgres trigger stamps `approved_by` (name looked up from profiles) and `approved_at` (proper ISO string) into the form's visible `data` fields on approval, regardless of which screen performs the approval. Client-side stamping helpers kept but fixed to overwrite blank pre-existing fields.
- **Approved forms are edit-locked at the database level**: an update changing `data` of an approved form is refused with a friendly message pointing to "Reopen to edit". Reopen clears the stamp. Known gap: users in stale tabs get a raw refusal until reload.
- Approval-stamp backfills/lock-trigger interactions: the trigger only fires on UPDATE; bulk backfills required temporarily disabling it. Legacy approved forms were backfilled and timestamps normalized to ISO.
- Authentication required for app access; auth secrets live in secure storage/environment — never committed or hardcoded (including demo/temporary values).

## Open questions & assumptions

- Assumption: timezone fixes are complete — verified in code and live DB, but not yet manually confirmed in a browser (e.g., opening a fresh HICS 202 in the evening).
- If wrong times persist on screen, a stale offline app copy is the suspected culprit; clear via "Reload app and retry."
- Not yet confirmed whether offline mode needs graceful handling for other networked flows beyond login (data sync, session refresh).
- Name-based matching for approval guards (IC, now Finance/Admin Section Chief) is fragile (duplicates, renames); consider matching by user ID or personnel-directory link.
- Unresolved: whether to reset the legacy over-threshold approved resource request ($14,500) back to "submitted" so it goes through Finance sign-off.
- Unverified: approval guards (including the new finance threshold) and the edit-lock under offline mode or concurrent approvals; stale-tab UX for lock refusals could be friendlier.