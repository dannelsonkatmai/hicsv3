/*
# Allow users to upsert their own profile row

1. Problem
- The app saves profile changes (e.g. "Save as my default position" on the
  incident overview dashboard) with an upsert. Postgres evaluates an upsert
  that could take either path against BOTH the INSERT and UPDATE policies.
- `profiles` had UPDATE policies (self + admin) but NO INSERT policy, so the
  upsert was rejected with "new row violates row-level security policy"
  (surfaced as HTTP 403). The save then fell into the offline outbox, where
  it fails forever and inflates the "X to sync" counter.

2. Modified Tables
- `profiles` (policy change only; no schema or data change).

3. Security
- Add `profiles_insert_self`: an authenticated user may insert their own
  profile row only (`id = auth.uid()`). Profile rows are normally created by
  the `handle_new_user` trigger, so this only covers the upsert path and
  does not allow creating profiles for other users, choosing an arbitrary
  `platform_role`, or joining another tenant via insert.

4. Important Notes
- Grants already cover INSERT on `profiles` for `authenticated`; only the
  policy was missing.
- Idempotent: drops the policy first if it already exists.
*/

DROP POLICY IF EXISTS "profiles_insert_self" ON profiles;

CREATE POLICY "profiles_insert_self" ON profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());
