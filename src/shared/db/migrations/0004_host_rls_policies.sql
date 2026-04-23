-- ============================================================
-- RLS Policies for SP3 Host Tables
-- Migration: 0004_host_rls_policies.sql
--
-- ⚠️  MANUAL APPLY REQUIRED — this file is NOT in the Drizzle journal
--     (_journal.json) because it contains only RLS DDL and no schema
--     changes. Apply via Supabase SQL Editor or psql before deploy.
--     Convention follows 0001_custom_constraints.sql (same pattern).
--
-- Scope: 10 tables — properties, property_translations, property_photos,
--        property_amenities, room_types, room_type_translations,
--        room_type_photos, room_type_pricing, seasonal_pricing, availability
--
-- Out of scope (deferred to a future SP):
--   pricing_suggestions   — TODO: needs host-owned SELECT + admin INSERT/UPDATE policy
--   amenities             — TODO: needs public SELECT (no auth required) + admin-only INSERT/UPDATE/DELETE
--   amenity_translations  — TODO: same as amenities — public read, admin write
--
-- Design rules:
--   1. Per-operation policies (NOT FOR ALL) on every table
--   2. Host ownership resolved server-side: host_id → host_profiles.id
--      → user_id = auth.uid() — never trust client-sent IDs
--   3. Every UPDATE has both USING (which rows to target) AND WITH CHECK
--      (what values the new row may have) to prevent row re-parenting attacks
--   4. Guests (any role including anon) can SELECT rows tied to status='active'
--   5. availability INSERT + UPDATE enforce source = 'platform' to prevent
--      application code from corrupting channel-manager rows
--   6. FORCE ROW LEVEL SECURITY applies policies to the table owner (postgres
--      role used by migration runners) — prevents accidental RLS bypass
-- ============================================================

BEGIN;

-- ============================================================
-- Performance indexes for RLS EXISTS subqueries
-- Without these, every RLS check becomes a sequential scan at scale.
-- ============================================================

-- 1-hop child tables: property_id → properties.id (PK, already indexed)
--    but we need indexes on the referencing side for outer→inner traversal
-- idx_property_translations_property_id: SKIPPED — covered by the Drizzle-generated
--   unique constraint uq_property_locale (property_id, locale); prefix is sufficient.

CREATE INDEX IF NOT EXISTS idx_property_photos_property_id
  ON property_photos (property_id);

-- property_amenities(property_id) is part of the composite PK — already indexed

-- 2-hop child tables: room_type_id → room_types.id (PK, already indexed)
-- idx_room_type_translations_room_type_id: SKIPPED — covered by the Drizzle-generated
--   composite unique index room_type_translations_room_type_id_locale_idx(room_type_id, locale)
-- idx_room_type_photos_room_type_id: SKIPPED — covered by the Drizzle-generated
--   composite unique index room_type_photos_room_type_id_sort_order_idx(room_type_id, sort_order)
CREATE INDEX IF NOT EXISTS idx_room_type_pricing_room_type_id
  ON room_type_pricing (room_type_id);

CREATE INDEX IF NOT EXISTS idx_seasonal_pricing_room_type_id
  ON seasonal_pricing (room_type_id);

-- idx_availability_room_type_id: SKIPPED — room_type_id is the leading column of
--   idx_availability_room_date(room_type_id, date, status); prefix is sufficient.

-- Ownership chain traversal indexes
-- idx_host_profiles_user_id: SKIPPED — host_profiles.user_id has a UNIQUE constraint;
--   Postgres automatically creates a unique index that serves the same purpose.
CREATE INDEX IF NOT EXISTS idx_properties_host_id_status
  ON properties (host_id, status);

CREATE INDEX IF NOT EXISTS idx_room_types_property_id
  ON room_types (property_id);

-- ============================================================
-- 1. properties
-- Ownership: host_id → host_profiles.id → user_id = auth.uid()
-- ============================================================
ALTER TABLE properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE POLICY "properties_select" ON properties
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM host_profiles hp WHERE hp.id = properties.host_id AND hp.user_id = auth.uid())
    OR status = 'active'
  );

CREATE OR REPLACE POLICY "properties_insert" ON properties
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM host_profiles hp WHERE hp.id = properties.host_id AND hp.user_id = auth.uid())
  );

CREATE OR REPLACE POLICY "properties_update" ON properties
  FOR UPDATE
  USING (
    EXISTS (SELECT 1 FROM host_profiles hp WHERE hp.id = properties.host_id AND hp.user_id = auth.uid())
  )
  WITH CHECK (
    -- Prevents changing host_id to another host's profile
    EXISTS (SELECT 1 FROM host_profiles hp WHERE hp.id = properties.host_id AND hp.user_id = auth.uid())
  );

CREATE OR REPLACE POLICY "properties_delete" ON properties
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM host_profiles hp WHERE hp.id = properties.host_id AND hp.user_id = auth.uid())
  );

-- ============================================================
-- 2. property_translations
-- Ownership: property_id → properties.host_id → host_profiles.user_id
-- ============================================================
ALTER TABLE property_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_translations FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE POLICY "property_translations_select" ON property_translations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_translations.property_id
        AND hp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM properties p
      WHERE p.id = property_translations.property_id
        AND p.status = 'active'
    )
  );

CREATE OR REPLACE POLICY "property_translations_insert" ON property_translations
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_translations.property_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "property_translations_update" ON property_translations
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_translations.property_id
        AND hp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    -- Prevents re-parenting: new property_id must also belong to this host
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_translations.property_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "property_translations_delete" ON property_translations
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_translations.property_id
        AND hp.user_id = auth.uid()
    )
  );

-- ============================================================
-- 3. property_photos
-- Ownership: property_id → properties.host_id → host_profiles.user_id
-- ============================================================
ALTER TABLE property_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_photos FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE POLICY "property_photos_select" ON property_photos
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_photos.property_id
        AND hp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM properties p
      WHERE p.id = property_photos.property_id
        AND p.status = 'active'
    )
  );

CREATE OR REPLACE POLICY "property_photos_insert" ON property_photos
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_photos.property_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "property_photos_update" ON property_photos
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_photos.property_id
        AND hp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_photos.property_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "property_photos_delete" ON property_photos
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_photos.property_id
        AND hp.user_id = auth.uid()
    )
  );

-- ============================================================
-- 4. property_amenities
-- Ownership: property_id → properties.host_id → host_profiles.user_id
-- Note: composite PK (property_id, amenity_id) — UPDATE has no
--       mutable columns in practice, but policy is included for completeness.
-- ============================================================
ALTER TABLE property_amenities ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_amenities FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE POLICY "property_amenities_select" ON property_amenities
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_amenities.property_id
        AND hp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM properties p
      WHERE p.id = property_amenities.property_id
        AND p.status = 'active'
    )
  );

CREATE OR REPLACE POLICY "property_amenities_insert" ON property_amenities
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_amenities.property_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "property_amenities_update" ON property_amenities
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_amenities.property_id
        AND hp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_amenities.property_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "property_amenities_delete" ON property_amenities
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = property_amenities.property_id
        AND hp.user_id = auth.uid()
    )
  );

-- ============================================================
-- 5. room_types
-- Ownership: property_id → properties.host_id → host_profiles.user_id
-- ============================================================
ALTER TABLE room_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_types FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE POLICY "room_types_select" ON room_types
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = room_types.property_id
        AND hp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM properties p
      WHERE p.id = room_types.property_id
        AND p.status = 'active'
    )
  );

CREATE OR REPLACE POLICY "room_types_insert" ON room_types
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = room_types.property_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "room_types_update" ON room_types
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = room_types.property_id
        AND hp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    -- Prevents moving a room type to another host's property
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = room_types.property_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "room_types_delete" ON room_types
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM properties p
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE p.id = room_types.property_id
        AND hp.user_id = auth.uid()
    )
  );

-- ============================================================
-- 6. room_type_translations
-- Ownership: room_type_id → room_types.property_id → properties.host_id
-- ============================================================
ALTER TABLE room_type_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_type_translations FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE POLICY "room_type_translations_select" ON room_type_translations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_translations.room_type_id
        AND hp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      WHERE rt.id = room_type_translations.room_type_id
        AND p.status = 'active'
    )
  );

CREATE OR REPLACE POLICY "room_type_translations_insert" ON room_type_translations
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_translations.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "room_type_translations_update" ON room_type_translations
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_translations.room_type_id
        AND hp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_translations.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "room_type_translations_delete" ON room_type_translations
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_translations.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

-- ============================================================
-- 7. room_type_photos
-- Ownership: room_type_id → room_types.property_id → properties.host_id
-- ============================================================
ALTER TABLE room_type_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_type_photos FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE POLICY "room_type_photos_select" ON room_type_photos
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_photos.room_type_id
        AND hp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      WHERE rt.id = room_type_photos.room_type_id
        AND p.status = 'active'
    )
  );

CREATE OR REPLACE POLICY "room_type_photos_insert" ON room_type_photos
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_photos.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "room_type_photos_update" ON room_type_photos
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_photos.room_type_id
        AND hp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_photos.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "room_type_photos_delete" ON room_type_photos
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_photos.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

-- ============================================================
-- 8. room_type_pricing
-- Ownership: room_type_id → room_types.property_id → properties.host_id
-- Guests can SELECT pricing of active properties (needed for booking UI)
-- ============================================================
ALTER TABLE room_type_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_type_pricing FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE POLICY "room_type_pricing_select" ON room_type_pricing
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      WHERE rt.id = room_type_pricing.room_type_id
        AND p.status = 'active'
    )
  );

CREATE OR REPLACE POLICY "room_type_pricing_insert" ON room_type_pricing
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "room_type_pricing_update" ON room_type_pricing
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "room_type_pricing_delete" ON room_type_pricing
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = room_type_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

-- ============================================================
-- 9. seasonal_pricing
-- Ownership: room_type_id → room_types.property_id → properties.host_id
-- ============================================================
ALTER TABLE seasonal_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE seasonal_pricing FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE POLICY "seasonal_pricing_select" ON seasonal_pricing
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = seasonal_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      WHERE rt.id = seasonal_pricing.room_type_id
        AND p.status = 'active'
    )
  );

CREATE OR REPLACE POLICY "seasonal_pricing_insert" ON seasonal_pricing
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = seasonal_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "seasonal_pricing_update" ON seasonal_pricing
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = seasonal_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = seasonal_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

CREATE OR REPLACE POLICY "seasonal_pricing_delete" ON seasonal_pricing
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = seasonal_pricing.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

-- ============================================================
-- 10. availability
-- Ownership: room_type_id → room_types.property_id → properties.host_id
--
-- source = 'platform' is enforced on INSERT and UPDATE.
-- 'channex' rows are written exclusively by the channel manager
-- integration — the application must never touch them.
-- Without this constraint, a bug or malicious call could corrupt
-- the channel manager's authoritative inventory data.
-- ============================================================
ALTER TABLE availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability FORCE ROW LEVEL SECURITY;

-- Hosts see all their own availability (all sources: platform + channex)
-- Guests (anon/authenticated non-host) see availability for active properties
-- to check booking dates. No source filter on the guest branch is intentional:
-- guests need to see the merged inventory picture (platform + channex rows).
CREATE OR REPLACE POLICY "availability_select" ON availability
  FOR SELECT USING (
    -- Host branch: owner sees all rows regardless of source
    EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = availability.room_type_id
        AND hp.user_id = auth.uid()
    )
    -- Guest branch: sees merged inventory for active properties (all sources intentional)
    OR EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      WHERE rt.id = availability.room_type_id
        AND p.status = 'active'
    )
  );

-- Application code may only insert platform-sourced rows
CREATE OR REPLACE POLICY "availability_insert" ON availability
  FOR INSERT WITH CHECK (
    source = 'platform'
    AND EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = availability.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

-- USING: restrict targeting to platform-sourced rows only (host must not
--        be able to touch channex rows even if other columns are unchanged)
-- WITH CHECK: new row values must also keep source = 'platform'
CREATE OR REPLACE POLICY "availability_update" ON availability
  FOR UPDATE
  USING (
    source = 'platform'
    AND EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = availability.room_type_id
        AND hp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    source = 'platform'
    AND EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = availability.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

-- source = 'platform' in USING ensures hosts cannot delete channex-owned rows
CREATE OR REPLACE POLICY "availability_delete" ON availability
  FOR DELETE USING (
    source = 'platform'
    AND EXISTS (
      SELECT 1 FROM room_types rt
      JOIN properties p ON p.id = rt.property_id
      JOIN host_profiles hp ON hp.id = p.host_id
      WHERE rt.id = availability.room_type_id
        AND hp.user_id = auth.uid()
    )
  );

COMMIT;
