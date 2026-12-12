# Project memory

## Product intent & audience

- Vite + React incident-management web app implementing ICS/HICS forms (HICS 202, 203, resource requests, cost analysis) backed by Supabase (auth + data).
- Offline-capable PWA: app assets cached for offline use; interacts with network-dependent flows like login.
- Audience includes U.S. users across time zones (e.g., Alaska); correctness of local-vs-UTC times matters, especially for evening use.
- Workspace has an Overview tab and a JAS/IRG tab; both display a shared Job Action Sheet (JAS) checklist per position (e.g., `jas:IC`), persisted as `jas_progress` rows.
- IAP (Incident Action Plan) tab supports two approval paths: step-by-step "IC Approve" and one-click "Approve & Assemble". Attached forms can be Draft or Approved; the assigned Incident Commander is defined via HIMT-tab org-chart assignment (position code `IC`).

## Brand personality & voice

- Errors and technical messages are translated into plain, friendly language with clear next steps rather than raw browser/network errors.
- Approval-guard messages name the specific blocker, e.g. "Only the assigned Incident Commander (Dr. Whitfield) can IC-approve the IAP" or count of forms still needing approval.

## Visual design & UX direction

- Login screen surfaces recoverable network failures via an explanatory message plus a primary "Reload app and retry" button that clears cached service-worker assets and reloads.
- Form date/time fields are prefilled with the device's local date and time, not server UTC.
- Approval UI hints should be accurate to behavior: don't promise automatic actions (e.g., don't say the app will approve drafts); point users to the correct tab (e.g., Forms tab) instead.

## Decisions, constraints & rationale

- Supabase is the auth/data backend; verified reachable server-side — "Failed to fetch" at login is browser-side (stale service worker cache, blocked preview connection, or extensions).
- All date/time handling is local-time based: shared helpers in utils (`todayLocal`, `localTime`, `isoToLocalDateTimeInput`, `localDateTimeToISO`) convert with the user's timezone offset; "needed by" datetimes are stored as exact instants and rendered back in local time.
- Database date columns must not use UTC-based defaults (`DEFAULT CURRENT_DATE` was removed); forms and auto-created rows (e.g., cost lines from purchase orders) stamp the user's local date explicitly. Audit any remaining UTC wall-clock string construction in new fields.
- JAS checklist state lives in `jas_progress` rows keyed by incident + position. Duplicates for the same key once caused tabs to read/write different rows (checks vanishing, progress stuck). Fixes: (1) DB uniqueness constraint on incident + position, (2) both Overview and JAS/IRG tabs use one shared hook, and (3) the hook unions checks across any legacy duplicate rows instead of trusting a single row — resilient to offline-queue replays.
- IAP approval must not auto-approve attached Draft forms: both approval paths first verify every attached form is Approved and refuse with a count otherwise. Rationale: silent draft approval produced invalid IAPs.
- IAP IC-approval is restricted to the user matching the Incident Commander assigned in the HIMT tab (position `IC`); if no IC is assigned, or the signer differs, approval is blocked with a clear message. Both approval paths enforce this. Current match is by name — approver must be signed in under the exact name in the HIMT assignment.
- Authentication required for app access; auth secrets live in secure storage/environment — never committed or hardcoded.

## Open questions & assumptions

- Assumption: timezone fixes are complete — verified in code and live DB, but not yet manually confirmed in a browser (e.g., opening a fresh HICS 202 in the evening to check the prepared date).
- If wrong times persist on screen, a stale offline app copy is the suspected culprit; clear via "Reload app and retry."
- Not yet confirmed whether offline mode needs graceful handling for other networked flows beyond login (e.g., data sync, session refresh).
- IC matching by name is fragile (duplicate names, rename mismatches); consider matching by user ID or personnel-directory link instead.
- Unverified: whether the new approval guards behave correctly under offline mode or concurrent approvals.