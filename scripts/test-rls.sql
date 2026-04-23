-- ============================================================
-- RLS Verification Script — Host Table Isolation Tests
-- ============================================================
-- Purpose: Verify that RLS policies correctly isolate host data
--          and prevent cross-host IDOR attacks.
--
-- How to run (Supabase SQL Editor):
--   1. Replace the UUIDs in the SETUP block below with real values
--      from your database. Seed test data if needed (see comments).
--   2. Run each BEGIN/ROLLBACK block individually.
--   3. Verify actual output matches the "Expected" comment.
--   4. ROLLBACK ensures no test data persists between blocks.
--
-- Required test data:
--   - Host A: a real user with a host_profile (HOST_A_USER_ID)
--   - Host B: a different user with a host_profile (HOST_B_USER_ID)
--   - Property A: owned by Host A, status = 'draft' (PROPERTY_A_ID)
--   - An active Property C: owned by Host A, status = 'active' (PROPERTY_C_ID)
--   - Room Type A: under PROPERTY_A_ID (ROOM_TYPE_A_ID)
-- ============================================================

-- ============================================================
-- SETUP — replace these with real UUIDs from your database
-- ============================================================
-- HOST_A_USER_ID     = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
-- HOST_B_USER_ID     = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
-- PROPERTY_A_ID      = 'cccccccc-cccc-cccc-cccc-cccccccccccc'  -- Host A, status='draft'
-- PROPERTY_B_ID      = 'ffffffff-ffff-ffff-ffff-ffffffffffff'  -- Host B, any status
-- PROPERTY_C_ID      = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'  -- Host A, status='active'
-- ROOM_TYPE_A_ID     = 'dddddddd-dddd-dddd-dddd-dddddddddddd'  -- under PROPERTY_A_ID
-- ROOM_TYPE_C_ID     = 'ffffffff-0000-0000-0000-ffffffffffff'  -- under PROPERTY_C_ID (active)

-- ============================================================
-- TEST 1: Host B cannot SELECT Host A's draft property
-- Expected: 0 rows (draft is not 'active'; Host B is not the owner)
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';

  -- Verify auth.uid() resolves correctly before running the test
  SELECT auth.uid() AS resolved_uid;
  -- Must equal HOST_B_USER_ID. If NULL, stop — Supabase runtime context is wrong.

  SELECT 'TEST 1 — Host B SELECT draft property of Host A' AS test;
  SELECT id, status FROM properties
  WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  -- Expected: 0 rows
ROLLBACK;

-- ============================================================
-- TEST 2: Host B cannot UPDATE Host A's property
-- Expected: UPDATE 0 (USING filters out the row before update attempt)
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 2 — Host B UPDATE Host A property' AS test;
  UPDATE properties SET status = 'active'
  WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  -- Expected: UPDATE 0
ROLLBACK;

-- ============================================================
-- TEST 3: Host B cannot DELETE Host A's property
-- Expected: DELETE 0
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 3 — Host B DELETE Host A property' AS test;
  DELETE FROM properties WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  -- Expected: DELETE 0
ROLLBACK;

-- ============================================================
-- TEST 4: Host B cannot SELECT Host A's room type pricing
-- Expected: 0 rows (property is draft; Host B is not the owner)
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 4 — Host B SELECT Host A room_type_pricing' AS test;
  SELECT * FROM room_type_pricing
  WHERE room_type_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  -- Expected: 0 rows
ROLLBACK;

-- ============================================================
-- TEST 5: Host A cannot INSERT availability with source = 'channex'
-- Expected: ERROR — new row violates WITH CHECK on "availability_insert"
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 5 — Host A INSERT availability with source=channex' AS test;
  INSERT INTO availability (room_type_id, date, status, available_count, source)
  VALUES (
    'dddddddd-dddd-dddd-dddd-dddddddddddd',
    CURRENT_DATE + 1,
    'available',
    5,
    'channex'
  );
  -- Expected: ERROR — new row violates row security policy "availability_insert"
ROLLBACK;

-- ============================================================
-- TEST 6: Host A cannot UPDATE availability to source = 'channex'
-- Requires: at least one availability row exists with source='platform'
--           for ROOM_TYPE_A_ID. Insert one first or use Test 12's INSERT.
--
-- Expected outcomes (two distinct paths):
--   a) If a source='platform' row EXISTS for this room_type_id:
--      ERROR — new row violates row security policy "availability_update"
--      (USING passes, WITH CHECK blocks the channex write)
--   b) If NO platform row exists for this room_type_id:
--      UPDATE 0 — USING filters out everything (no platform rows to target)
--      This is still correct; there is simply nothing to corrupt.
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 6 — Host A UPDATE availability.source to channex' AS test;

  -- Seed a platform row so the USING clause has something to match
  INSERT INTO availability (room_type_id, date, status, available_count, source)
  VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd', CURRENT_DATE + 2, 'available', 2, 'platform')
  ON CONFLICT DO NOTHING;

  -- Now attempt to flip source to channex — must raise ERROR
  UPDATE availability
  SET source = 'channex'
  WHERE room_type_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  -- Expected: ERROR — new row violates row security policy "availability_update"
ROLLBACK;

-- ============================================================
-- TEST 7: Host A CAN read their own draft property (positive test)
-- Expected: 1 row returned
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 7 — Host A SELECT their own draft property' AS test;
  SELECT id, status FROM properties
  WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  -- Expected: 1 row with status = 'draft'
ROLLBACK;

-- ============================================================
-- TEST 8: Anonymous guest sees ONLY active properties
-- Expected: only rows with status = 'active'
-- Requires: at least 1 draft and 1 active property exist in the DB
-- ============================================================
BEGIN;
  SET LOCAL role = anon;

  SELECT 'TEST 8 — Anonymous guest SELECT all properties' AS test;
  SELECT id, status FROM properties;
  -- Expected: only rows where status = 'active'
  -- Must NOT include: 'draft', 'pending_review', 'suspended', 'archived'

  -- Verification: this query should return 0 rows if RLS is working
  SELECT id, status FROM properties WHERE status != 'active';
  -- Expected: 0 rows
ROLLBACK;

-- ============================================================
-- TEST 9: Host B cannot read Host A's property_photos (draft)
-- Expected: 0 rows
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 9 — Host B SELECT Host A property_photos (draft)' AS test;
  SELECT id FROM property_photos
  WHERE property_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  -- Expected: 0 rows
ROLLBACK;

-- ============================================================
-- TEST 10: Host B cannot read Host A's availability
-- Expected: 0 rows (property is draft)
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 10 — Host B SELECT Host A availability' AS test;
  SELECT id, date, available_count FROM availability
  WHERE room_type_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  -- Expected: 0 rows
ROLLBACK;

-- ============================================================
-- TEST 11: Host B cannot INSERT into Host A's property (cross-host injection)
-- Expected: ERROR — new row violates WITH CHECK on "property_translations_insert"
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 11 — Host B INSERT property_translation into Host A property' AS test;
  INSERT INTO property_translations
    (property_id, locale, name, description, address, city, province)
  VALUES
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'en',
     'Injected', 'Malicious description', 'Evil St', 'Bangkok', 'BKK');
  -- Expected: ERROR — new row violates row security policy "property_translations_insert"
ROLLBACK;

-- ============================================================
-- TEST 12: Host A CAN INSERT availability with source = 'platform'
-- Expected: INSERT 1 (positive test — platform source is allowed)
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 12 — Host A INSERT availability with source=platform' AS test;
  INSERT INTO availability (room_type_id, date, status, available_count, source)
  VALUES (
    'dddddddd-dddd-dddd-dddd-dddddddddddd',
    CURRENT_DATE + 30,
    'available',
    3,
    'platform'
  );
  -- Expected: INSERT 1
ROLLBACK;

-- ============================================================
-- TEST 13: Anonymous role cannot mutate availability (INSERT / DELETE)
-- Expected: ERROR — new row violates row security policy (no auth.uid())
-- ============================================================
BEGIN;
  SET LOCAL role = anon;

  SELECT 'TEST 13 — anon INSERT into availability' AS test;
  INSERT INTO availability (room_type_id, date, status, available_count, source)
  VALUES (
    'dddddddd-dddd-dddd-dddd-dddddddddddd',
    CURRENT_DATE + 5,
    'available',
    1,
    'platform'
  );
  -- Expected: ERROR — new row violates row security policy "availability_insert"
ROLLBACK;

-- ============================================================
-- TEST 14: Host B cannot re-parent Host A's property_translation
--          by changing property_id to one Host B owns (IDOR via UPDATE)
-- Expected: UPDATE 0 (USING filters out Host A's row — Host B doesn't own it)
--           The seed INSERT and the attacker UPDATE are in ONE transaction so
--           the row actually exists when Host B tries to update it. If the row
--           were somehow visible, WITH CHECK would block the re-parent.
-- Requires: PROPERTY_B_ID — a property owned by Host B (add to SETUP block)
-- ============================================================
-- PROPERTY_B_ID = 'ffffffff-ffff-ffff-ffff-ffffffffffff'  -- Host B, any status

BEGIN;
  -- Step 1: seed a Host-A translation row (as the postgres/service role)
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';

  INSERT INTO property_translations
    (property_id, locale, name, description, address, city, province)
  VALUES
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'en',
     'Host A Place', 'Nice stay', 'Main St', 'Bangkok', 'BKK')
  ON CONFLICT DO NOTHING;

  -- Step 2: switch to Host B and attempt the re-parent
  SET LOCAL "request.jwt.claims" = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 14 — Host B re-parents Host A translation to Host B property' AS test;

  UPDATE property_translations
  SET property_id = 'ffffffff-ffff-ffff-ffff-ffffffffffff'
  WHERE property_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
    AND locale = 'en';
  -- Expected: UPDATE 0 (USING filters out Host A's row — Host B doesn't own it)
ROLLBACK;

-- ============================================================
-- TEST 15: Host B cannot DELETE Host A's seasonal_pricing (3-hop ownership)
-- Expected: DELETE 0
-- Requires: a seasonal_pricing row under ROOM_TYPE_A_ID
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 15 — Host B DELETE Host A seasonal_pricing (3-hop)' AS test;
  DELETE FROM seasonal_pricing
  WHERE room_type_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  -- Expected: DELETE 0 (3-hop ownership chain: seasonal_pricing → room_types → properties → host_profiles → user_id)
ROLLBACK;

-- ============================================================
-- TEST 16: Host A CAN INSERT a property_translation (positive)
-- Expected: INSERT 1
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 16 — Host A INSERT property_translation on own property' AS test;
  INSERT INTO property_translations
    (property_id, locale, name, description, address, city, province)
  VALUES
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'th',
     'บ้านพักโฮสต์ A', 'ที่พักดีมาก', 'ถนนหลัก', 'กรุงเทพ', 'กรุงเทพมหานคร');
  -- Expected: INSERT 1
ROLLBACK;

-- ============================================================
-- TEST 17: Host A CAN UPDATE their own property_photo (positive)
-- Expected: UPDATE 1
-- Note: photo row is seeded inside this transaction so the test is
--       self-contained and deterministic regardless of DB state.
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 17 — Host A UPDATE their own property_photo' AS test;

  -- Seed a photo row so the UPDATE always has something to target
  INSERT INTO property_photos (property_id, storage_path, url, thumbnail_url, sort_order)
  VALUES (
    'cccccccc-cccc-cccc-cccc-cccccccccccc',
    'properties/test/rls-test-photo.webp',
    'https://example.com/rls-test-photo.webp',
    'https://example.com/rls-test-thumb.webp',
    0
  );
  -- Expected: INSERT 1

  UPDATE property_photos
  SET sort_order = 1
  WHERE property_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
    AND storage_path = 'properties/test/rls-test-photo.webp';
  -- Expected: UPDATE 1 (deterministic — row was just inserted above)
ROLLBACK;

-- ============================================================
-- TEST 18: Host A CAN INSERT and UPDATE room_type_pricing (positive)
-- Expected: INSERT 1 (or upsert) then UPDATE 1
-- Note: room_type_id is UNIQUE in room_type_pricing (1 pricing row per room type).
--       ON CONFLICT DO UPDATE ensures the test works even if a pricing row already
--       exists for ROOM_TYPE_A_ID in the database.
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 18 — Host A INSERT + UPDATE room_type_pricing on own room type' AS test;
  INSERT INTO room_type_pricing
    (room_type_id, nightly_rate, currency)
  VALUES
    ('dddddddd-dddd-dddd-dddd-dddddddddddd', 1500.00, 'THB')
  ON CONFLICT (room_type_id) DO UPDATE SET nightly_rate = EXCLUDED.nightly_rate;
  -- Expected: INSERT 1 (or UPDATE 1 on conflict — either means RLS allowed the write)

  UPDATE room_type_pricing
  SET nightly_rate = 1800.00
  WHERE room_type_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  -- Expected: UPDATE 1
ROLLBACK;

-- ============================================================
-- TEST 19: Anonymous guest CAN SELECT property_translations of active property
-- Expected: rows returned (positive — active property data is public)
-- Requires: at least 1 translation row for PROPERTY_C_ID
-- ============================================================
BEGIN;
  SET LOCAL role = anon;

  SELECT 'TEST 19 — anon SELECT property_translations of active property' AS test;
  SELECT locale, name FROM property_translations
  WHERE property_id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  -- Expected: 1+ rows (translations of active property are publicly readable)

  -- Verify: anon CANNOT see translations of the draft property
  SELECT locale, name FROM property_translations
  WHERE property_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  -- Expected: 0 rows (draft property translations are invisible to anon)
ROLLBACK;

-- ============================================================
-- TEST 20: Anonymous guest CAN SELECT availability of active property
-- Expected: rows returned (positive — guests need availability to check dates)
-- Requires: at least 1 availability row for ROOM_TYPE_C_ID
-- ============================================================
BEGIN;
  SET LOCAL role = anon;

  SELECT 'TEST 20 — anon SELECT availability of active property' AS test;
  SELECT date, available_count, source FROM availability
  WHERE room_type_id = 'ffffffff-0000-0000-0000-ffffffffffff';
  -- Expected: 1+ rows (availability of active property visible to all)

  -- Verify: anon CANNOT see availability of draft property's room types
  SELECT date, available_count FROM availability
  WHERE room_type_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  -- Expected: 0 rows (draft property availability invisible to anon)
ROLLBACK;

-- ============================================================
-- TEST 21: Host A CAN INSERT a new property for themselves (positive)
-- Expected: INSERT 1 — ownership resolved via subquery, not client-sent ID
-- ============================================================
BEGIN;
  SET LOCAL role = authenticated;
  SET LOCAL "request.jwt.claims" = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}';

  SELECT auth.uid() AS resolved_uid;
  SELECT 'TEST 21 — Host A INSERT new property owned by themselves' AS test;

  INSERT INTO properties (host_id, slug, type, latitude, longitude)
  VALUES (
    (SELECT id FROM host_profiles WHERE user_id = auth.uid()),
    'rls-test-property-' || gen_random_uuid()::text,
    'house',
    '13.7563',
    '100.5018'
  );
  -- Expected: INSERT 1
  -- Note: host_id is resolved via subquery from auth.uid() — not from client input.
  --       If HOST_A has no host_profile, EXISTS fails and INSERT is blocked (correct).
ROLLBACK;

-- ============================================================
-- SUMMARY CHECKLIST
-- ============================================================
-- [ ] TEST 1:  Host B cannot SELECT draft property of Host A        → 0 rows
-- [ ] TEST 2:  Host B cannot UPDATE Host A's property               → UPDATE 0
-- [ ] TEST 3:  Host B cannot DELETE Host A's property               → DELETE 0
-- [ ] TEST 4:  Host B cannot SELECT Host A's pricing                → 0 rows
-- [ ] TEST 5:  source='channex' INSERT blocked                      → ERROR
-- [ ] TEST 6:  source='channex' UPDATE blocked                      → ERROR (requires platform row to exist)
-- [ ] TEST 7:  Host A CAN read their own draft property             → 1 row
-- [ ] TEST 8:  Anonymous guest sees only active properties          → active only
-- [ ] TEST 9:  Host B cannot read Host A's property_photos          → 0 rows
-- [ ] TEST 10: Host B cannot read Host A's availability             → 0 rows
-- [ ] TEST 11: Host B cannot INSERT into Host A's property          → ERROR
-- [ ] TEST 12: Host A CAN insert platform availability              → INSERT 1
-- [ ] TEST 13: anon cannot INSERT availability                      → ERROR
-- [ ] TEST 14: Host B re-parenting UPDATE blocked by USING          → UPDATE 0
-- [ ] TEST 15: Host B cannot DELETE Host A's seasonal_pricing       → DELETE 0
-- [ ] TEST 16: Host A CAN INSERT property_translation               → INSERT 1
-- [ ] TEST 17: Host A CAN INSERT + UPDATE their own property_photo  → INSERT 1, UPDATE 1
-- [ ] TEST 18: Host A CAN INSERT + UPDATE room_type_pricing         → INSERT/UPSERT 1, UPDATE 1
-- [ ] TEST 19: anon CAN SELECT translations of active property      → 1+ rows; draft → 0 rows
-- [ ] TEST 20: anon CAN SELECT availability of active property      → 1+ rows; draft → 0 rows
-- [ ] TEST 21: Host A CAN INSERT new property for themselves        → INSERT 1
