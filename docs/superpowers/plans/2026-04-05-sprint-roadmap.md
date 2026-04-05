# Sprint Roadmap — RoomDee

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Track all sub-project tasks sprint-by-sprint from SP2 onwards — one source of truth for scope, detail, and progress.

**Architecture:** Hybrid server/client — Server Components fetch data, Client Components handle forms via Server Actions. All mutations go through `src/modules/[domain]/actions/`. DB reads live in `src/modules/[domain]/queries/`.

**Tech Stack:** Next.js 16 (App Router), Supabase (Postgres + Auth + Storage), Drizzle ORM, Zod, next-intl, Tailwind CSS, Leaflet

**Photo Storage Decision:** Supabase Storage (not Cloudinary). Buckets: `property-photos`, `room-type-photos`, `avatars`.

**Note on DB schema:** `property_photos` and `room_type_photos` tables in the original spec use `cloudinary_id`. Since we use Supabase Storage, use the `url` field for the public Storage URL. The `cloudinary_id` column should be treated as `storage_path` (path within the bucket) until a migration renames it.

---

## Sprint Roadmap Table

| Sprint   | Sub-Project | Focus                                                                                                  | Tasks | Status         |
| -------- | ----------- | ------------------------------------------------------------------------------------------------------ | ----- | -------------- |
| Sprint 1 | SP2         | Register, Settings, Auth Middleware                                                                    | 3     | ✅ Done        |
| Sprint 2 | SP2         | Login, Forgot Password, OAuth, Become Host, Bookings History                                           | 5     | 🔄 In Progress |
| Sprint 3 | SP3         | Dashboard Shell, Property List, Create Property, Room Type List, Create Room Type, Base Pricing        | 6     | 📋 Planned     |
| Sprint 4 | SP3         | Edit Property, Room Type Photos, Edit Room Type, Seasonal Pricing, Availability Calendar, RLS Policies | 6     | 📋 Planned     |

---

## SP2 — Auth UI + User Module

**Branch:** `feat/sub-project-2`
**Scope:** Login/register UI, OAuth, password reset, account settings, become-host flow, guest bookings history.

---

### Sprint 1 — COMPLETED ✅

| Task                                                | GitHub Issue | Status  |
| --------------------------------------------------- | ------------ | ------- |
| Register page + email verification                  | #3           | ✅ Done |
| Account settings page                               | #6           | ✅ Done |
| Auth middleware: route protection + session refresh | #9           | ✅ Done |

---

### Sprint 2 — In Progress 🔄

---

#### Task: Login Page

**GitHub Issue:** #2
**Difficulty:** 🟡 Medium
**Assigned to:** Witchaya

**Description:**
Implement the login page at `/[locale]/(auth)/login`. Email/password via server action. Google OAuth via client-side browser redirect.

**Scope:**

- `LoginForm` client component using `useActionState`
- `loginUser` server action: Zod validate → verify Turnstile → `signInWithPassword` → redirect
- `OAuthButtons` + `OAuthButton` components for Google OAuth (extensible for future providers)
- `?next=` param: read from `useSearchParams`, pass as hidden input, validate with `isSafeNext()` before redirect
- Turnstile widget rendered in form

**Files:**

- Create: `src/modules/auth/actions/login-user.ts`
- Create: `src/modules/auth/components/LoginForm.tsx`
- Create: `src/modules/auth/components/OAuthButton.tsx`
- Create: `src/modules/auth/components/OAuthButtons.tsx`
- Create: `src/modules/auth/validators/login.ts`
- Modify: `src/modules/auth/types.ts` — add `LoginResult` type
- Modify: `src/modules/auth/index.ts` — export `LoginForm`
- Modify: `app/[locale]/(auth)/login/page.tsx` — replace placeholder
- Modify: `messages/en.json` + `messages/th.json` — add login keys

**Security:**

- `isSafeNext(next)`: must start with `/`, must not contain `//`
- Turnstile token verified server-side via `verifyTurnstile()` (copied from `register-user.ts`)
- Generic `invalidCredentials` error — never hint which field is wrong
- Rate limiting already in `proxy.ts` (5 req/min for auth routes)

**Acceptance Criteria:**

- [ ] Email/password login calls `signInWithPassword()` and creates valid session cookie
- [ ] Google OAuth button triggers OAuth flow redirecting to `/[locale]/(auth)/callback`
- [ ] Turnstile widget renders; form blocked if token missing or invalid
- [ ] `invalidCredentials` error shown inline on wrong credentials
- [ ] `?next=` param used for post-login redirect; falls back to `/`
- [ ] Authenticated users visiting `/login` are redirected away (proxy middleware)
- [ ] `pnpm build` passes with no TypeScript errors

---

#### Task: Forgot Password + Reset Flow

**GitHub Issue:** #4
**Difficulty:** 🟡 Medium
**Assigned to:** Witchaya

**Description:**
Implement forgot password page and reset password page using Supabase `resetPasswordForEmail`.

**Scope:**

- Forgot password page: email input → server action calls `resetPasswordForEmail` → success toast
- Reset password page: new password input → `updateUser` after OAuth callback delivers token
- Rate limit: max 1 request per 60 seconds per user (Upstash Redis)
- Generic success message regardless of whether email exists (prevent email enumeration)

**Files:**

- Create: `src/modules/auth/actions/send-password-reset.ts`
- Create: `src/modules/auth/actions/update-password.ts`
- Create: `src/modules/auth/components/ForgotPasswordForm.tsx`
- Create: `src/modules/auth/components/ResetPasswordForm.tsx`
- Create: `app/[locale]/(auth)/forgot-password/page.tsx`
- Create: `app/[locale]/(auth)/reset-password/page.tsx`
- Modify: `messages/en.json` + `messages/th.json`

**Security:**

- Always return generic success message — never reveal if email exists
- Rate limit `sendPasswordReset`: 1 req / 60s per user via Upstash Redis

**Acceptance Criteria:**

- [ ] Submitting email calls `resetPasswordForEmail` and shows success toast
- [ ] Success message shown regardless of whether email is registered
- [ ] Rate limit enforced (1 req / 60s)
- [ ] Reset password page validates new password (min 8 chars, uppercase, number)
- [ ] `pnpm build` passes

---

#### Task: Google OAuth Callback + Session Handling

**GitHub Issue:** #5
**Difficulty:** 🟡 Medium
**Assigned to:** Nonnnchun

**Description:**
Update `callback/page.tsx` to handle `?next=` redirect param after OAuth sign-in completes.

**Scope:**

- Read `?next=` from `useSearchParams`
- Validate with `isValidNext()` (starts with `/`, no `//`)
- On `SIGNED_IN` event: redirect to `nextPath` if valid, else `/`
- Handle error events gracefully (log, redirect to login)

**Files:**

- Modify: `app/[locale]/(auth)/callback/page.tsx`

**Security:**

- `isValidNext(path)`: `path.startsWith("/") && !path.includes("//")`
- Never redirect to external URLs

**Acceptance Criteria:**

- [ ] Post-OAuth redirect lands on `?next=` destination if valid
- [ ] Falls back to `/` if `?next=` is missing or invalid
- [ ] Error event during OAuth redirects to `/login`
- [ ] `pnpm build` passes

---

#### Task: Become a Host Flow

**GitHub Issue:** #8
**Difficulty:** 🟡 Medium
**Assigned to:** Nonnnchun

**Description:**
Multi-step form at `/[locale]/(guest)/account/become-host` that upgrades a guest to host role.

**Scope:**

- Step 1: Business name (required), tax ID (required)
- Step 2: Payout preference — Opn Connect or Stripe Connect (store preference only; actual connect flows are SP5)
- Step 3: Confirmation screen
- Server action: verify no existing host role → encrypt tax ID with pgcrypto → insert `host_profiles` + `user_roles` in transaction → redirect to `/[locale]/(host)/dashboard`
- Guard: if user already has host role, redirect away
- Collect host bio as part of this flow (stored in `host_profiles`)

**Files:**

- Create: `app/[locale]/(guest)/account/become-host/page.tsx`
- Create: `src/modules/auth/actions/become-host.ts`
- Create: `src/modules/auth/components/BecomeHostForm.tsx`
- Modify: `messages/en.json` + `messages/th.json`

**Security:**

- Encrypt tax ID: `pgp_sym_encrypt(taxId, env.ENCRYPTION_KEY)` via Drizzle `sql` helper
- Entire insert wrapped in a DB transaction
- Verify `supabase.auth.getUser()` — never trust client-sent userId

**Acceptance Criteria:**

- [ ] Multi-step form collects business name, tax ID, bio, payout preference
- [ ] Tax ID encrypted with pgcrypto before storage
- [ ] `host_profiles` + `user_roles` (host) inserted in single transaction
- [ ] Existing hosts redirected away from this page
- [ ] After submit: redirect to `/(host)/dashboard`
- [ ] `pnpm build` passes

---

#### Task: Guest Bookings History Page

**GitHub Issue:** #7
**Difficulty:** 🟢 Easy
**Assigned to:** Nonnnchun

**Description:**
Page at `/[locale]/(guest)/account/bookings` listing all bookings for the logged-in guest.

**Scope:**

- Fetch bookings scoped to `guest_id = user.id` (IDOR safe)
- Display: property name, dates, status, total amount
- Status badge per booking (pending / confirmed / cancelled etc.)
- Empty state when no bookings

**Files:**

- Create: `src/modules/booking/queries/get-guest-bookings.ts`
- Create: `src/modules/booking/components/BookingCard.tsx`
- Create: `app/[locale]/(guest)/account/bookings/page.tsx`
- Modify: `src/modules/booking/index.ts`

**Security:**

- Query always scoped: `where(eq(bookings.guestId, user.id))`

**Acceptance Criteria:**

- [ ] Only shows bookings belonging to logged-in user
- [ ] Status displayed with correct label per booking state
- [ ] Empty state shown when no bookings
- [ ] `pnpm build` passes

---

## SP3 — Host Dashboard + Listing Management

**Branch:** `feat/sub-project-3` (branch from `main` after SP2 merges)
**Scope:** Host dashboard shell, property CRUD, room type CRUD, photos, amenities, base pricing, seasonal pricing, availability calendar, RLS policies.

**Module to create:** `src/modules/host/` with full structure:

```
src/modules/host/
├── actions/
├── queries/
├── components/
├── validators/
├── types.ts
└── index.ts
```

---

### Sprint 3 — Planned 📋

**Parallel Work Note:** Nonnnchun will design Figma wireframes/designs during Sprint 3 (target completion: end of Week 2). Code tasks use rough Tailwind UI initially; styling refinement happens after Figma is ready (Week 3-4). This parallel approach keeps the team moving while waiting for design assets.

---

#### Task 1: Host Dashboard Shell + Layout + Overview Stats

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3

**Description:**
Create the `src/modules/host/` module scaffold, update the host layout, and build the dashboard overview page with basic stats.

**Scope:**

- Scaffold `src/modules/host/` module structure (types, index, empty action/query/component dirs)
- Update `(host)/layout.tsx`: host sidebar navigation (Properties, Calendar, Payouts), role guard already in place — confirm redirect to `/become-host` for non-hosts
- Dashboard overview page: total properties, total room types, upcoming bookings count (can be placeholder stats until SP4)
- Add i18n keys under `host.*` namespace in both locale files

**Files:**

- Create: `src/modules/host/types.ts`
- Create: `src/modules/host/index.ts`
- Create: `src/modules/host/queries/get-host-stats.ts`
- Create: `src/modules/host/components/HostSidebar.tsx`
- Create: `src/modules/host/components/DashboardStats.tsx`
- Modify: `app/[locale]/(host)/layout.tsx`
- Create: `app/[locale]/(host)/dashboard/page.tsx`
- Modify: `messages/en.json` + `messages/th.json` — add `host.*` namespace

**Acceptance Criteria:**

- [ ] Host users see dashboard with sidebar navigation
- [ ] Non-host users are redirected to `/become-host`
- [ ] Dashboard overview page renders stats (can be 0 if no data)
- [ ] Sidebar links to Properties, Calendar (placeholder), Payouts (placeholder)
- [ ] All visible strings use `useTranslations("host")` — no hardcoded text
- [ ] `pnpm build` passes

---

#### Task 2: Property List Page

**Difficulty:** 🟢 Easy
**GitHub Label:** sp3

**Description:**
Page listing all properties owned by the logged-in host.

**Scope:**

- Drizzle query: fetch properties with translations (preferred locale) scoped to `host_profiles.user_id = user.id`
- Display: property name, type, status badge (draft / pending_review / active / suspended)
- "Create property" button → `/properties/new`
- Click card → `/properties/[id]/edit`
- Empty state when host has no properties yet

**Files:**

- Create: `src/modules/host/queries/get-host-properties.ts`
- Create: `src/modules/host/components/PropertyCard.tsx`
- Create: `app/[locale]/(host)/properties/page.tsx`
- Modify: `src/modules/host/index.ts`

**Security:**

- Query joins through `host_profiles` to match `user.id` — never fetch by `host_id` alone

**Acceptance Criteria:**

- [ ] Only shows properties belonging to the logged-in host
- [ ] Status badge renders correctly for all 5 status values
- [ ] Empty state shown when no properties exist
- [ ] "Create property" button navigates to `/properties/new`
- [ ] `pnpm build` passes

---

#### Task 3: Create Property Form

**Difficulty:** 🔴 Hard
**GitHub Label:** sp3

**Description:**
Full property creation form — the most complex form in SP3. Covers basic info, bilingual content, PostGIS location, amenities (many-to-many), and photo upload to Supabase Storage.

**Scope:**

- Basic info: `type` (hotel/resort/condo/rental_house), `booking_mode`, `payment_policy`, `cancellation_policy`, `pet_friendly`, `slug` (auto-generated from EN name, editable)
- Bilingual: `name`, `description`, `address`, `city`, `province` in both `th` and `en` (inserts 2 rows in `property_translations`)
- Location: Leaflet map picker → stores as PostGIS `GEOGRAPHY(POINT, 4326)` via `ST_MakePoint`
- Amenities: fetch all from `amenities` + `amenity_translations`, checkbox/toggle UI → insert into `property_amenities`
- Photos: client-side preview via `URL.createObjectURL`. Upload flow:
  1. Client requests signed upload URL from `getPropertyPhotoSignedUrl()` server action
  2. Server returns Supabase signed URL (valid 1 hour)
  3. Client uploads directly to Supabase Storage bucket `property-photos/{userId}/{propertyId}/{filename}` (bypass server, no size limit on server side)
  4. Client receives public URL after successful upload
  5. Client submits form with `storage_path` array (relative paths within bucket)
  6. Server action validates paths, stores metadata in `property_photos` table with public URLs
- Multi-step or single scrollable form (team's UI choice)
- Server action: auth check → Zod validate → DB transaction (insert property + 2 translations + amenities) → return propertyId + signed URL endpoint for client photo upload

**Files:**

- Create: `src/modules/host/validators/property.ts`
- Create: `src/modules/host/actions/create-property.ts`
- Create: `src/modules/host/actions/upload-property-photo.ts`
- Create: `src/modules/host/queries/get-amenities.ts`
- Create: `src/modules/host/components/PropertyForm.tsx`
- Create: `src/modules/host/components/LocationPicker.tsx`
- Create: `src/modules/host/components/AmenitiesPicker.tsx`
- Create: `src/modules/host/components/PropertyPhotoUpload.tsx`
- Create: `app/[locale]/(host)/properties/new/page.tsx`
- Modify: `src/modules/host/index.ts`

**Security:**

- `supabase.auth.getUser()` at the top of every server action — never trust client-sent userId
- File upload server-side validation:
  - Max size: 10MB (`MAX_UPLOAD_SIZE_BYTES` constant)
  - Allowed MIME: `image/jpeg`, `image/png`, `image/webp`
  - Verify magic bytes using `file-type` package — do not trust `Content-Type` header
- Slug must be URL-safe: lowercase, hyphens only — validate with Zod regex
- Entire property + translations + amenities inserted in a single DB transaction
- IDOR: property `host_id` derived from `host_profiles` lookup by `user.id` — never from form input

**Acceptance Criteria:**

- [ ] Property created with correct `host_id` (from session, not form)
- [ ] Both `th` and `en` rows inserted into `property_translations`
- [ ] Amenities saved correctly in `property_amenities` (many-to-many)
- [ ] Photos uploaded to Supabase Storage `property-photos` bucket
- [ ] Photo public URL stored in `property_photos.url`
- [ ] File upload rejects files over 10MB server-side
- [ ] File upload rejects non-image MIME types via magic bytes check
- [ ] Location stored as PostGIS POINT (not plain lat/lng text)
- [ ] Slug unique constraint handled — show error if slug taken
- [ ] All visible strings use i18n keys
- [ ] `pnpm build` passes

---

#### Task 4: Room Type List Page

**Difficulty:** 🟢 Easy
**GitHub Label:** sp3

**Description:**
Page listing all room types for a given property, scoped to the logged-in host.

**Scope:**

- Drizzle query: fetch room types + translations for a property, verify property belongs to host
- Display: room type name (locale-aware), max_guests, nightly_rate (from `room_type_pricing` if exists), total_units
- "Add room type" button → `/properties/[id]/room-types/new`
- Click row → `/properties/[id]/room-types/[roomTypeId]/edit`
- Empty state when no room types

**Files:**

- Create: `src/modules/host/queries/get-room-types.ts`
- Create: `src/modules/host/components/RoomTypeCard.tsx`
- Create: `app/[locale]/(host)/properties/[id]/room-types/page.tsx`
- Modify: `src/modules/host/index.ts`

**Security:**

- Verify `property.host_id` matches `host_profiles.id` where `user_id = user.id` before returning room types (prevent IDOR)

**Acceptance Criteria:**

- [ ] Only shows room types for properties owned by the logged-in host
- [ ] Displays nightly_rate if pricing exists, placeholder if not
- [ ] Empty state rendered when no room types exist
- [ ] `pnpm build` passes

---

#### Task 5: Create Room Type Form

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3

**Description:**
Form to create a new room type under a property.

**Scope:**

- Bilingual: `name` and `description` in `th` and `en` (inserts 2 rows in `room_type_translations`)
- Room specs: `max_guests`, `bedrooms`, `bathrooms`, `total_units`
- Stay limits: `min_stay_nights`, `max_stay_nights` (optional — null = no limit)
- Display order: `sort_order`
- Server action: auth + ownership check → Zod validate → insert `room_types` + 2 translation rows in transaction

**Files:**

- Create: `src/modules/host/validators/room-type.ts`
- Create: `src/modules/host/actions/create-room-type.ts`
- Create: `src/modules/host/components/RoomTypeForm.tsx`
- Create: `app/[locale]/(host)/properties/[id]/room-types/new/page.tsx`
- Modify: `src/modules/host/index.ts`

**Zod validation rules:**

- `min_stay_nights`: int, min 1
- `max_stay_nights`: int, min 1, nullable — if provided must be ≥ `min_stay_nights`
- `total_units`: int, min 1
- `max_guests`: int, min 1

**Security:**

- Verify property belongs to authenticated host before inserting room type (IDOR protection)
- Derive `property_id` from URL param — validate it belongs to host in server action

**Acceptance Criteria:**

- [ ] Room type created with both `th` and `en` translations
- [ ] Validation rejects `max_stay_nights` < `min_stay_nights`
- [ ] `total_units` and `max_guests` must be ≥ 1
- [ ] Server action scoped to authenticated host (IDOR safe)
- [ ] `pnpm build` passes

---

#### Task 6: Base Pricing Form

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3

**Description:**
Form to set base pricing for a room type. Uses upsert (INSERT ... ON CONFLICT DO UPDATE) since a room type may or may not have existing pricing.

**Scope:**

- Fields: `nightly_rate`, `weekly_discount` (%), `monthly_discount` (%), `deposit_percentage` (%), `currency` (THB / USD)
- Prefill from existing `room_type_pricing` row if it exists
- Upsert on submit
- Money: `nightly_rate` is `DECIMAL(12,2)` → Drizzle returns as `string` → always `parseFloat()` before display math

**Files:**

- Create: `src/modules/host/validators/pricing.ts`
- Create: `src/modules/host/actions/upsert-base-pricing.ts`
- Create: `src/modules/host/queries/get-base-pricing.ts`
- Create: `src/modules/host/components/BasePricingForm.tsx`
- Create: `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/page.tsx`
- Modify: `src/modules/host/index.ts`

**Zod validation rules:**

- `nightly_rate`: number, min 1
- `weekly_discount`, `monthly_discount`, `deposit_percentage`: number, min 0, max 1 (stored as decimal: 0.10 = 10%)
- `currency`: enum `['THB', 'USD']`

**Security:**

- Verify room type belongs to authenticated host before upsert
- Never trust `room_type_id` from form body — read from URL param and verify ownership

**Acceptance Criteria:**

- [ ] Form prefills existing pricing if row exists
- [ ] Upsert creates row on first save, updates on subsequent saves
- [ ] Discount fields validated between 0–100%
- [ ] `parseFloat()` used before any arithmetic on money values
- [ ] Currency defaults to `THB`
- [ ] `pnpm build` passes

---

#### Task 7: RLS Policies for Host Tables

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3, backend

**Description:**
Write Row Level Security policies for all tables touched in SP3. RLS is the last line of defence — even if application code has a bug, the DB refuses unauthorized access.

**Scope:**
Write RLS policies for:

- `properties` — host can CRUD their own, guests can SELECT active only
- `property_translations` — same ownership as properties
- `property_photos` — same ownership as properties
- `property_amenities` — same ownership as properties
- `room_types` — same ownership chain via properties
- `room_type_translations` — same
- `room_type_photos` — same
- `room_type_pricing` — same
- `seasonal_pricing` — same
- `availability` — host can UPDATE their own; guests can SELECT available dates

**Files:**

- Create: `src/shared/db/migrations/0002_host_rls_policies.sql`

**Key RLS pattern for host-owned tables:**

```sql
-- Host owns property
CREATE POLICY "host_owns_property" ON properties
  FOR ALL USING (
    host_id IN (
      SELECT id FROM host_profiles WHERE user_id = auth.uid()
    )
  );

-- Guests can read active properties
CREATE POLICY "public_read_active_properties" ON properties
  FOR SELECT USING (status = 'active');
```

**Acceptance Criteria:**

- [ ] Host can only CRUD their own properties/room types/pricing/availability
- [ ] Guests can SELECT active properties and available room types
- [ ] A host cannot read or modify another host's data (verified manually)
- [ ] Policies applied and enabled on all 10 tables listed above
- [ ] Migration file committed to `src/shared/db/migrations/`

---

### Sprint 4 — Planned 📋

---

#### Task 8: Edit Property + Status Management + Delete

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3

**Description:**
Edit existing property details, change status, and delete with confirmation.

**Scope:**

- Edit form: same fields as create form, prefilled with existing data (reuse `PropertyForm` component)
- Status change: dropdown or button group for draft → pending_review → active transitions
- Delete: confirm modal — user must type the property name to confirm, then cascade delete

**Files:**

- Create: `src/modules/host/actions/update-property.ts`
- Create: `src/modules/host/actions/delete-property.ts`
- Create: `src/modules/host/queries/get-property-detail.ts`
- Modify: `src/modules/host/components/PropertyForm.tsx` — accept `initialData` prop for prefill mode
- Create: `app/[locale]/(host)/properties/[id]/edit/page.tsx`

**Security:**

- Both `update-property` and `delete-property` verify `property.host_id` matches authenticated user's `host_profiles.id` before any mutation
- Delete: validate typed name matches `property_translations.name` (either locale) before proceeding

**Acceptance Criteria:**

- [ ] Edit form prefills all fields including both locale translations
- [ ] Status can be changed and persists correctly
- [ ] Delete requires typing property name to confirm
- [ ] Cannot edit or delete another host's property (IDOR safe)
- [ ] `pnpm build` passes

---

#### Task 9: Room Type Photo Upload

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3

**Description:**
Upload photos for a room type to Supabase Storage bucket `room-type-photos`.

**Scope:**

- Client-side preview via `URL.createObjectURL` before upload
- Upload flow (same as Task 3):
  1. Client requests signed upload URL from `getRoomTypePhotoSignedUrl()` server action
  2. Server returns Supabase signed URL (valid 1 hour)
  3. Client uploads directly to Supabase Storage bucket `room-type-photos/{userId}/{roomTypeId}/{filename}` (bypass server)
  4. Client receives public URL after successful upload
  5. Client submits form with `storage_path` array
  6. Server validates paths, stores metadata in `room_type_photos` table with public URLs
- Support multiple photos, reorder via `sort_order`
- Delete individual photo (removes from Storage + DB row)

**Files:**

- Create: `src/modules/host/actions/get-room-type-photo-signed-url.ts`
- Create: `src/modules/host/actions/delete-room-type-photo.ts`
- Create: `src/modules/host/components/RoomTypePhotoUpload.tsx`
- Create: `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/photos/page.tsx`
- Modify: `src/modules/host/index.ts`

**Security:**

- Verify room type belongs to authenticated host before issuing signed URL or deleting photo
- Rate limit: 20 signed URL requests per 5 minutes per user (already in `getRateLimitKey` — verify `/signed-url` path is included)
- Signed URLs valid for 1 hour only — client must re-request if expired

**Acceptance Criteria:**

- [ ] Client requests signed URL from server
- [ ] Server returns valid Supabase signed upload URL
- [ ] Client-side preview shown before upload
- [ ] Photos uploaded directly to Storage (server not involved in file transfer)
- [ ] Public URL stored in DB after successful client upload
- [ ] Photos can be deleted (Storage + DB row)
- [ ] Rate limit enforced on signed URL requests
- [ ] `pnpm build` passes

---

#### Task 10: Edit + Delete Room Type

**Difficulty:** 🟢 Easy
**GitHub Label:** sp3

**Description:**
Edit room type details and delete with confirmation.

**Scope:**

- Edit form: same fields as create form, prefilled (reuse `RoomTypeForm` component)
- Delete: confirm modal, cascade deletes translations + photos + pricing

**Files:**

- Create: `src/modules/host/actions/update-room-type.ts`
- Create: `src/modules/host/actions/delete-room-type.ts`
- Modify: `src/modules/host/components/RoomTypeForm.tsx` — accept `initialData` prop
- Create: `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/edit/page.tsx`

**Security:**

- Verify room type belongs to authenticated host before any mutation

**Acceptance Criteria:**

- [ ] Edit form prefills both locale translations and all spec fields
- [ ] Delete removes room type and cascades (translations, photos, pricing)
- [ ] Cannot edit or delete another host's room type (IDOR safe)
- [ ] `pnpm build` passes

---

#### Task 11: Seasonal Pricing + No-Overlap Validation

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3

**Description:**
Create and manage seasonal pricing overrides for a room type. The DB has an `EXCLUDE USING gist` constraint that prevents overlapping date ranges per `room_type_id`.

**Scope:**

- Form: `name`, `start_date`, `end_date`, `nightly_rate`
- List existing seasonal pricing rules for the room type
- Delete a seasonal pricing rule
- The DB EXCLUDE constraint handles overlap prevention at the DB level — but show a friendly error when it fires (catch Postgres error code `23P01`)

**Files:**

- Create: `src/modules/host/actions/create-seasonal-pricing.ts`
- Create: `src/modules/host/actions/delete-seasonal-pricing.ts`
- Create: `src/modules/host/queries/get-seasonal-pricing.ts`
- Create: `src/modules/host/components/SeasonalPricingForm.tsx`
- Create: `src/modules/host/components/SeasonalPricingList.tsx`
- Modify: `app/[locale]/(host)/properties/[id]/room-types/[roomTypeId]/pricing/page.tsx`

**Zod validation rules:**

- `start_date`, `end_date`: valid date strings
- `end_date` must be after `start_date`
- `nightly_rate`: number, min 1

**Error handling:**

- Catch Postgres error code `23P01` (exclusion constraint violation) → return user-friendly "Date range overlaps with an existing rule"

**Acceptance Criteria:**

- [ ] Seasonal pricing rules listed below base pricing form
- [ ] New rule created and shown in list
- [ ] Overlapping date ranges rejected with friendly error message (not a 500)
- [ ] Rules can be deleted
- [ ] `end_date` must be after `start_date` (Zod validation)
- [ ] `pnpm build` passes

---

#### Task 12: Availability Calendar + Block Dates

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3

**Description:**
Calendar UI for host to view and manage availability of a room type. Hosts can block/unblock specific dates to prevent guest bookings.

**Scope:**

- Calendar view showing each date's status: available / blocked / booked (read-only for booked)
- Click a date to toggle blocked/available (for dates not already booked)
- Batch: select date range → block/unblock all
- Reads from `availability` table (`source = 'platform'`)
- Server action updates `availability.status` for the given dates

**Files:**

- Create: `src/modules/host/queries/get-availability.ts`
- Create: `src/modules/host/actions/update-availability.ts`
- Create: `src/modules/host/components/AvailabilityCalendar.tsx`
- Create: `app/[locale]/(host)/properties/[id]/calendar/page.tsx`
- Modify: `src/modules/host/index.ts`

**Security:**

- Verify room type belongs to authenticated host before read/write
- Only allow status changes on `source = 'platform'` rows — never modify `source = 'channex'` rows

**Acceptance Criteria:**

- [ ] Calendar renders current month with correct status per date
- [ ] Host can block/unblock available dates
- [ ] Booked dates are displayed read-only (cannot be unblocked by host)
- [ ] Only `source = 'platform'` rows are modified
- [ ] `pnpm build` passes

---
