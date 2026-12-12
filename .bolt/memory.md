# Project memory

## Product intent & audience

- Vite + React incident-management web app implementing ICS/HICS forms (HICS 202, 203, resource requests, cost analysis) backed by Supabase (auth + data).
- Offline-capable PWA: app assets cached for offline use; interacts with network-dependent flows like login.
- Audience includes U.S. users across time zones; local-vs-UTC time correctness matters, especially evening use.
- Workspace has Overview and JAS/IRG tabs; both display a shared Job Action Sheet checklist per position (e.g., `jas:IC`), persisted as `jas_progress` rows.
- IAP tab supports two approval paths: step-by-step "IC Approve" and one-click "Approve & Assemble". Attached forms can be Draft or Approved; the assigned Incident Commander is defined via HIMT-tab org-chart assignment (position code `IC`).
- Status boards (incl. bed board) feed SitRep metrics; SitReps snapshot metrics at creation time.
- Labor pool supports check-in/check-out per incident; duplicate check-ins allowed only with explicit warning + confirm.
- Patient tracking includes Patient Tracking and Evacuation count panels plus Casualty Count and Family Reunification notes; contains PHI-sensitive free-text notes.
- Form Defaults page manages template-column rows (e.g., 59-row contact lists) with per-tab editors, inline editing, save/delete.
- Plans area: EOP & Plan Library editor and Plan Builder with a publish step; plan documents carry effective and next-review dates.
- Exercises area: scheduling an exercise auto-creates a draft AAR immediately (titled after the exercise, objectives copied as blank findings); AARs progress draft → review → final. Cancelling an exercise leaves its auto-created draft AAR in place — manual deletion required.
- Procurement orders can be created from approved resource requests; each order auto-creates a cost line in the Costs panel.

## Brand personality & voice

- Errors and technical messages translated into plain, friendly language with clear next steps rather than raw browser/network errors.
- Validation and approval-guard messages name the specific blocker or field (e.g., occupied vs. staffed beds, assigned IC or Finance chief name, count of forms still needing approval, the two conflicting dates).
- UI copy must accurately describe behavior — no over-promising (e.g., IAP wording says forms filled *before* creating the IAP attach automatically; later forms attach from a list below).
- Auto-created artifacts get visible provenance labels: the auto-created AAR is marked "Automatically created" until first edit/save.

## Visual design & UX direction

- Display labels: raw stored codes (unit types like `ed`, `icu`, `ob`, `ppe`, categories like `acute_care`) must never surface in tables/dropdowns — a shared labels helper in utils renders proper names ("ED", "ICU", "OB", "PPE", "Acute Care") with a title-case fallback for unknown values. Stored codes stay as-is; labels are display-only.
- Tables must fit their container and wrap long text instead of overflowing horizontally — row action buttons (Approve/Deny, edit/delete) must stay visible at normal widths.
- Consistent 24-hour time formatting app-wide; shared "Saved" stamps must not mix 12-hour formats.
- Position lists (Overview picker, JAS tab, admin Job Action Sheets page) sort by HICS command-structure order — IC first, then Command staff, Operations, Planning, Logistics, Finance — via a shared sorting helper, not alphabetically by code. HIMT org chart is already correctly ordered.
- Login screen surfaces recoverable network failures via an explanatory message plus a primary "Reload app and retry" button that clears cached service-worker assets and reloads.
- Form date/time fields are prefilled with the device's local date and time, not server UTC.
- Validation happens at the shared status-board editor on save, with red inline messages naming the exact offending field.
- Approved forms are read-only in the UI; editing requires an explicit "Reopen to edit" action that clears the approval stamp.
- Soft/confirmable warnings pattern: blocking-ish validations show a yellow inline warning naming the specifics; the submit button relabels so genuine repeats require explicit confirm; warning clears when the input changes. Reserve hard errors for invalid data.
- Edit/delete affordances follow the BoardsTab row pattern: per-row edit and remove buttons; editing opens the shared form pre-filled and preserves the row's original recorded time (keep the row id so the modal updates instead of duplicating).
- Form Defaults: invalid email/phone cells get red highlighting plus a per-cell message; Save disabled with a red banner counting invalid entries until fixed; blanks always allowed. Unsaved-changes leave triggers a "Leave without saving?" confirm.
- Plan date validation: red message naming both dates, Save/Publish disabled until fixed (hard error, not warning).
- Form prefill pattern: forms can auto-fill from tab data at start (HICS 203 ← command assignments; HICS 202 ← Objectives tab, each objective + priority as a row). Prefilled tables stay editable before saving; existing saved forms are unchanged; empty source data leaves the table empty. Prefill source is noted in the form UI.

## Decisions, constraints & rationale

- Supabase is the auth/data backend; verified reachable server-side — "Failed to fetch" at login is browser-side (stale service worker cache, blocked preview connection, or extensions).
- All date/time handling is local-time based via shared utils (`todayLocal`, `localTime`, `isoToLocalDateTimeInput`, `localDateTimeToISO`); DB columns avoid UTC-based defaults.
- JAS checklist state lives in `jas_progress` rows keyed by incident + position; both tabs use one shared hook unioning checks across legacy duplicate rows.
- IAP approval must not auto-approve attached Draft forms: both paths verify every attached form is Approved and refuse with a count otherwise.
- IAP IC-approval restricted to the user matching the HIMT-assigned Incident Commander (position `IC`), matched by exact name.
- Finance threshold guard ($10,000) enforced in the Resources tab's Approve flow: requires HIMT-assigned Finance/Administration Section Chief (name match); no chief assigned → blocked with pointer to HIMT tab.
- Known legacy data issue: one over-threshold request ($14,500) approved before the guard existed remains approved; may need resetting to "submitted".
- Form approval stamping is server-side via Postgres trigger (`approved_by`/`approved_at` into form `data` on UPDATE); legacy forms backfilled with ISO timestamps. Approved forms edit-locked at DB level with "Reopen to edit" message; known gap: stale tabs get a raw refusal until reload.
- Status-board editor validates on save: negative counts rejected; bed math validated (Occupied ≤ Staffed, Occupied + Available ≤ Staffed). Existing bad rows need manual correction (SitReps don't auto-update).
- Labor-pool duplicate check-in: client-side name match (case/whitespace-insensitive, excluding released entries); yellow warning + "Check In Anyway"; client-side only.
- PHI privacy check runs on save and edit for tracking/evacuation entries and casualty/reunification notes; flags name-shaped text (names, honorifics, age/sex shorthand, MRNs, DOBs), tuned to avoid false positives. Applies only to new saves — stored PHI must be cleaned manually.
- Form Defaults rewritten to batch saves and deletes into single requests (was one request per row — slow and allowed deleted rows to reappear mid-leave). Unsaved-changes guard uses React Router's `useBlocker`; app root uses `createBrowserRouter`/`RouterProvider`.
- Plan documents: next-review date earlier than effective date is blocked as hard validation in both editors. Two legacy rows still have the problem, left for the user to fix.
- Exercise → AAR: AAR created on first scheduling, never a second on edits; first edit/save converts it to a normal draft. Cancelled exercises do not auto-delete their AAR; auto-removal offered a…