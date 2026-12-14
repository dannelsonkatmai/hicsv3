# Project memory

## Product intent & audience

- Vite + React incident-management web app implementing ICS/HICS forms (HICS 202, 203, 213, 214 activity log, resource requests, cost analysis) backed by Supabase (auth + data).
- Offline-capable PWA: app assets cached for offline use; interacts with network-dependent flows like login.
- Audience includes U.S. users across time zones; local-vs-UTC time correctness matters, especially evening use.
- Workspace has Overview and JAS/IRG tabs; both display a shared Job Action Sheet checklist per position (e.g., `jas:IC`), persisted as `jas_progress` rows.
- IAP tab supports two approval paths: step-by-step "IC Approve" and one-click "Approve & Assemble". Attached forms can be Draft or Approved; the assigned Incident Commander is defined via HIMT-tab org-chart assignment (position code `IC`).
- Status boards (incl. bed board) feed SitRep metrics; SitReps snapshot metrics at creation time.
- Labor pool supports check-in/check-out per incident; duplicate check-ins allowed only with explicit warning + confirm.
- Patient tracking includes Patient Tracking and Evacuation count panels plus Casualty Count and Family Reunification notes; contains PHI-sensitive free-text notes.
- Form Defaults page manages template-column rows (e.g., 59-row contact lists) with per-tab editors, inline editing, save/delete; contacts live in `form_defaults` under the `personnel` category.
- Plans area: EOP & Plan Library editor and Plan Builder with a publish step; plan documents carry effective and next-review dates.
- Exercises area: scheduling an exercise auto-creates a draft AAR (objectives copied as blank findings); AARs progress draft → review → final. Cancelling an exercise leaves its draft AAR — manual deletion required.
- Procurement orders can be created from approved resource requests; each order auto-creates a cost line in the Costs panel.
- Incidents store a scenario chosen at activation. The IRG tab auto-opens the matching Incident Response Guide on load (with provenance note); dropdown allows switching; unmatched scenario values prompt a manual pick.

## Brand personality & voice

- Errors and technical messages translated into plain, friendly language with clear next steps rather than raw browser/network errors.
- Validation and approval-guard messages name the specific blocker or field (e.g., occupied vs. staffed beds, assigned IC or Finance chief name, count of forms still needing approval, the two conflicting dates).
- UI copy must accurately describe behavior — no over-promising.
- Auto-created artifacts get visible provenance labels (e.g., auto-created AAR marked "Automatically created" until first edit/save).

## Visual design & UX direction

- Raw stored codes (unit types like `ed`, `icu`, categories like `acute_care`) never surface in tables/dropdowns — shared labels helper renders proper names with title-case fallback.
- Tables must fit their container and wrap long text instead of overflowing horizontally — row action buttons stay visible at normal widths.
- Consistent 24-hour time formatting app-wide; shared "Saved" stamps must not mix 12-hour formats.
- Position lists sort by HICS command-structure order (IC, Command staff, Operations, Planning, Logistics, Finance) via a shared sorting helper, not alphabetically.
- Login screen surfaces recoverable network failures via explanatory message plus "Reload app and retry" button that clears cached service-worker assets and reloads.
- Form date/time fields prefill with device's local date/time, not server UTC.
- Validation at shared status-board editor on save, red inline messages naming the offending field.
- Approved forms are read-only; editing requires explicit "Reopen to edit" that clears the approval stamp.
- Soft/confirmable warnings pattern: yellow inline warning naming specifics; submit button relabels so genuine repeats require explicit confirm; warning clears on input change. Reserve hard errors for invalid data.
- Edit/delete affordances follow the BoardsTab row pattern: per-row edit/remove buttons; editing opens shared form pre-filled and preserves the row's original recorded time (keep row id so the modal updates, not duplicates).
- Form Defaults: invalid email/phone cells red-highlighted with per-cell message; Save disabled with red banner counting invalid entries; blanks allowed; "Leave without saving?" confirm on unsaved changes.
- Plan date validation: red message naming both dates, Save/Publish disabled until fixed (hard error).
- Form prefill pattern: forms can auto-fill from tab data at start (HICS 203 ← command assignments; HICS 202 ← Objectives tab); prefill source noted in form UI. HICS 213 "To (Name)/To (Position)" fields use a picker at the top listing active (non-released) HIMT org-chart assignments in command-structure order; choosing fills both fields, still hand-editable; picker hidden when form is locked or no one is assigned.

## Decisions, constraints & rationale

- Supabase is the auth/data backend; verified reachable server-side — "Failed to fetch" at login is browser-side (stale service-worker cache, blocked preview connection, or extensions).
- All date/time handling is local-time based via shared utils (`todayLocal`, `localTime`, `isoToLocalDateTimeInput`, `localDateTimeToISO`); DB columns avoid UTC-based defaults.
- JAS checklist state lives in `jas_progress` rows keyed by incident + position; both tabs use one shared hook unioning checks across legacy duplicate rows.
- IAP approval must not auto-approve attached Draft forms: both paths verify every attached form is Approved and refuse with a count otherwise.
- IAP IC-approval restricted to the user matching the HIMT-assigned Incident Commander (position `IC`), matched by exact name.
- Finance threshold guard ($10,000) enforced in Resources tab's Approve flow: requires HIMT-assigned Finance/Administration Section Chief (name match); no chief → blocked with pointer to HIMT tab.
- Known legacy data issue: one over-threshold request ($14,500) approved before the guard existed remains approved; may need resetting to "submitted".
- Form approval stamping is server-side via Postgres trigger (`approved_by`/`approved_at` into form `data` on UPDATE); legacy forms backfilled with ISO timestamps. Approved forms edit-locked at DB level; known gap: stale tabs get a raw refusal until reload.
- Status-board editor validates on save: negative counts rejected; bed math validated (Occupied ≤ Staffed, Occupied + Available ≤ Staffed). Existing bad rows need manual correction (SitReps don't auto-update).
- Labor-pool duplicate check-in: client-side name match (case/whitespace-insensitive, excluding released entries); yellow warning + "Check In Anyway"; client-side only.
- PHI privacy check runs on save/edit for tracking/evacuation entries and casualty/reunification notes; flags name-shaped text (names, honorifics, age/sex shorthand, MRNs, DOBs), tuned to avoid false positives. Applies only to new saves — stored PHI must be cleaned manually.
- Form Defaults rewritten to batch saves/deletes into single requests; unsaved-changes guard uses React Router's `useBlocker`; app root uses `createBrowserRouter`/`RouterProvider`.
- Plan documents: next-review earlier than effective is hard-blocked in both editors; two legacy rows still have the problem, left for the user.
- Exercise → AAR: AAR created on first scheduling, never a second on edits; first edit/save converts it to a normal draft.
- HIMT position-assignment dialog offers Form Defaults contacts (59-list) as a picker alongside the personnel directory and manual entry; choosing a contact auto-fills name/phone (editable before assigning). Contacts link by name only when picked from defaults; the personnel picker remains the way to link to a stored directory record.
- HICS 213 recipient picker reads HIMT assignments for the current incident, filtered to active (non-released) entries, reusing the workspace's incident context; manual typing remains avail…