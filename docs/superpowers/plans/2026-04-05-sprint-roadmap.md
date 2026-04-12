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
| Sprint 4 | SP3         | Edit Property, Room Type Photos, Edit Room Type, Seasonal Pricing, Availability Calendar, RLS Policies | 7     | 📋 Planned     |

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

**⚠️ Review Notes**

- 🚫 **NR-02 BLOCKER:** `useTranslations()` is a Client Component hook — use `await getTranslations("host")` and make `dashboard/page.tsx` async (Server Component). Current code will crash in production.
- 🔴 **V-46:** `get-host-stats.ts` query must explicitly scope to `WHERE host_id IN (SELECT id FROM host_profiles WHERE user_id = auth.uid())` — naive `COUNT(*)` leaks platform-wide stats to every host.
- 🔴 **QA-33:** Define exact stats shape in `types.ts`: `{ totalProperties: number; activeProperties: number; pendingBookings: number }` — "can be 0" is not a testable acceptance criterion.
- 🟡 **QA-03:** Add `src/modules/host/queries/` directory and `src/modules/host/types.ts` to the file list — neither exists yet.
- 🟡 **QA-22:** `get-host-stats.ts` belongs in `src/modules/host/queries/`, not `actions/` — it is a read operation.
- 🟡 **NR-20/QA-18:** Define the full `host.*` i18n namespace structure before coding starts (e.g., `host.dashboard.*`, `host.sidebar.*`). Update both `messages/en.json` and `messages/th.json`.
- 🟡 **QA-31:** Verify all new host route segments are covered by `getRequiredRole()` in `src/shared/middleware/auth.ts`.

---

#### Task 2: Property List Page

**Difficulty:** 🟢 Easy
**GitHub Label:** sp3

**Description:**
Page listing all properties owned by the logged-in host.

**Scope:**

- Drizzle query: fetch properties with translations (preferred locale) scoped to `host_profiles.user_id = user.id`
- Display: property name, type, status badge (draft / pending_review / active / suspended / archived)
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

**⚠️ Review Notes**

- 🔴 **A-07/V-38:** Use a single `JOIN` query (properties + translations + first photo) — never loop-query per property (N+1). Add cursor-based pagination — unbounded query will full-scan for hosts with many properties (DB-06).
- 🔴 **NR-17:** `PropertyCard` must guard against null photo URL from `LEFT JOIN` — copy `getSafeThumbnailUrl()` pattern from `BookingCard.tsx`. Render a placeholder `<div>` when photo is null, not `<Image>`.
- 🔴 **QA-27:** Ownership chain in query: verify `properties → host_profiles.user_id = user.id` — never query by `host_id` alone.
- 🟡 **NR-21:** Use `Link` from `@/shared/lib/i18n/routing`, NOT from `"next/link"` — raw `next/link` strips locale prefix.
- 🟡 **QA-17:** Add AC: `PropertyCard` displays fallback string (e.g., "Untitled Property") when `property_translations` row is missing.
- 🟡 **QA-18:** Add i18n keys to `messages/en.json` + `messages/th.json` (status badges, empty state, button labels).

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
  6. Server action validates paths, stores metadata in `property_photos` table with `url`, `storage_path`, `thumbnail_url` (use same URL as `url` initially — thumbnail generation is out of scope for SP3), and `sort_order`
- Multi-step or single scrollable form (team's UI choice)
- Server action: auth check → Zod validate → DB transaction (insert property + 2 translations + amenities) → return propertyId + signed URL endpoint for client photo upload

**Zod validation rules:**

- `type`: enum `PROPERTY_TYPES` (`hotel | resort | condo | rental_house`)
- `booking_mode`: enum `BOOKING_MODES` (`instant | request`)
- `payment_policy`: enum `PAYMENT_POLICIES` (`full_upfront | deposit | monthly`)
- `cancellation_policy`: enum `CANCELLATION_POLICIES` (`flexible | moderate | strict | non_refundable`)
- `slug`: string, lowercase, hyphens and letters/numbers only — regex `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`
- `pet_friendly`: boolean
- `latitude`, `longitude`: number (from map picker)
- `name`, `address`, `city`, `province`: non-empty string (both locales)
- `description`: non-empty string (both locales)

**Files:**

- Create: `src/modules/host/validators/property.ts`
- Create: `src/modules/host/actions/create-property.ts`
- Create: `src/modules/host/actions/get-property-photo-signed-url.ts`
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

**⚠️ Review Notes**

- 🚫 **NR-03 BLOCKER:** Leaflet accesses `window` at import → crashes SSR. Wrap `LocationPicker` with `dynamic(() => import('./LocationPicker'), { ssr: false })` inside a Client Component. Must fix before the page will build.
- 🚫 **V-30 BLOCKER:** Signed URL issued before `property_id` exists — client can forge signed URL path for another host's property. **Fix:** Create the property record (as draft) in a first DB write, then issue the signed URL using the returned `propertyId`.
- 🚫 **V-31 BLOCKER:** Client-submitted `storage_path` array is trusted for DB insert. **Fix:** Verify each path starts with `property-photos/{userId}/{propertyId}/` server-side before inserting into `property_photos`.
- 🚫 **DB-07 BLOCKER:** PostGIS `ST_MakePoint` UPDATE must be inside the same `db.transaction()` block — if it runs after the transaction commits and fails, the property row permanently has `location = NULL`.
- 🔴 **QA-02:** Add `actions/save-property-photo.ts` to the file list — needed to persist `url`, `storage_path`, `thumbnail_url`, `sort_order` to `property_photos` after client upload. This action is not named anywhere.
- 🔴 **NR-05:** Use `.safeParse()` + return `{ success: false; fieldErrors: Record<string, string[]> }` — `.parse()` throws unhandled `ZodError` → 500 on any validation failure.
- 🔴 **NR-06:** Use `z.coerce.number()` for `latitude`/`longitude` — `formData.get()` returns string, `z.number()` fails silently.
- 🔴 **NR-10/QA-07:** `host_id` on `properties` is `host_profiles.id` — NOT `user.id`. Add a `getHostProfileOrThrow(userId)` helper in `src/modules/host/queries/`. Using `user.id` as `host_id` causes FK constraint failure at runtime.
- 🔴 **V-37:** Verify amenity IDs exist in `amenities` table before the transaction — `SELECT COUNT(*) WHERE id IN (amenityIds)` and compare. Unhandled FK error leaks a timing oracle.
- 🔴 **NR-12:** Photo `storage_path` array cannot be sent as typed array through `FormData`. Serialize: `photos.forEach((p, i) => formData.append(\`photo\_${i}\_path\`, p.storagePath))` and deserialize on server.
- 🔴 **V-40/DB-17:** Slug must be generated server-side as `${slugify(name)}-${nanoid(6)}` — never trust client-supplied slug as-is. Note: catching `23505` to retry aborts the outer transaction without a savepoint — use `nanoid(6)` suffix to make collision negligible instead.
- 🟡 **V-43/QA-29:** Define Supabase Storage bucket (`property-photos`) visibility policy: recommend private + signed read URLs. Draft property photos are guessable by UUID path if bucket is public.
- 🟡 **NR-14:** Create `src/shared/components/BilingualInput.tsx` for consistent bilingual field handling. Distinguish host-authored content (th/en name, description) from UI translation strings (labels, buttons via `useTranslations`).
- 🟡 **NR-22:** Per-photo upload progress state required: model `UploadedPhoto[]` with `status: "uploading" | "done" | "error"` per item. Single spinner is insufficient for multi-file upload.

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

**⚠️ Review Notes**

- 🔴 **NR-16/A-07:** `get-room-types.ts` must use a single `LEFT JOIN` on `room_type_pricing` for `nightly_rate` — never issue a separate query per room type (N+1).
- 🔴 **QA-27:** Ownership chain: verify `room_types → properties → host_profiles.user_id = user.id` before returning data. URL param `[id]` alone is not sufficient.
- 🔴 **NR-17:** Guard null photo URL from `LEFT JOIN` — use `getSafeThumbnailUrl()` pattern. Render placeholder `<div>` when photo is null.
- 🔴 **DB-06:** Add cursor-based pagination — unbounded query can full-scan for properties with many room types.
- 🟡 **QA-18:** Add i18n keys to `messages/en.json` + `messages/th.json` (room type list labels, empty state, nightly rate placeholder).

---

#### Task 5: Create Room Type Form

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3

**Description:**
Form to create a new room type under a property.

**Scope:**

- Bilingual: `name` (required) and `description` (optional) in `th` and `en` (inserts 2 rows in `room_type_translations`)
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

- `name`: non-empty string (both locales)
- `description`: optional string, nullable (both locales)
- `max_guests`: int, min 1
- `bedrooms`: int, min 0
- `bathrooms`: int, min 0
- `total_units`: int, min 1
- `min_stay_nights`: int, min 1
- `max_stay_nights`: int, min 1, nullable — if provided must be ≥ `min_stay_nights`
- `sort_order`: int, min 0, default 0

**Security:**

- Verify property belongs to authenticated host before inserting room type (IDOR protection)
- Derive `property_id` from URL param — validate it belongs to host in server action

**Acceptance Criteria:**

- [ ] Room type created with both `th` and `en` translations
- [ ] Validation rejects `max_stay_nights` < `min_stay_nights`
- [ ] `total_units` and `max_guests` must be ≥ 1
- [ ] Server action scoped to authenticated host (IDOR safe)
- [ ] `pnpm build` passes

**⚠️ Review Notes**

- 🔴 **NR-05:** Use `.safeParse()` + return `fieldErrors` — `.parse()` throws unhandled `ZodError` → 500.
- 🔴 **NR-10:** `host_id` for property ownership is `host_profiles.id` — NOT `user.id`. Use `getHostProfileOrThrow(userId)` helper.
- 🔴 **QA-27:** Ownership chain in server action: `property_id → properties.host_id → host_profiles.user_id = user.id` — validate before insert.
- 🔴 **DB-10:** Add DB CHECK constraint: `CHECK (max_stay_nights IS NULL OR max_stay_nights >= min_stay_nights)`. Mirror in Zod `.refine()`.
- 🟡 **DB-21:** Add `updatedAt` timestamp + `set_updated_at` trigger to `room_types` schema.
- 🟡 **QA-10:** Add AC: "Submitting with no max stay is valid and stores NULL in database."
- 🟡 **QA-18:** Add i18n keys to `messages/en.json` + `messages/th.json`.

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
- `weekly_discount`, `monthly_discount`, `deposit_percentage`: number, min 0, max 100 (stored as percentage: 10.00 = 10%)
- `currency`: enum `['THB', 'USD']`

**Security:**

- Verify room type belongs to authenticated host before upsert
- Never trust `room_type_id` from form body — read from URL param and verify ownership

**Acceptance Criteria:**

- [ ] Form prefills existing pricing if row exists
- [ ] Upsert creates row on first save, updates on subsequent saves
- [ ] Discount fields validated between 0–100 (percentage, e.g. 10.00 = 10%)
- [ ] `parseFloat()` used before any arithmetic on money values
- [ ] Currency defaults to `THB`
- [ ] `pnpm build` passes

**⚠️ Review Notes**

- 🚫 **DB-03 BLOCKER:** Upsert conflict target must explicitly be `roomTypePricing.roomTypeId`: `.onConflictDoUpdate({ target: roomTypePricing.roomTypeId, set: { nightlyRate: ..., weeklyDiscount: ..., ... } })`. Using the wrong target causes a silent no-op — data lost without error.
- 🔴 **NR-07:** Use `z.coerce.number()` for all pricing fields — `formData.get()` returns strings and `z.number()` fails.
- 🔴 **QA-27:** Ownership chain: `room_type_id → room_types → properties → host_profiles.user_id = user.id`. Never trust `room_type_id` from form body — read from URL param and verify ownership.
- 🔴 **DB-09:** Add DB CHECK constraints: `CHECK (nightly_rate > 0)`, `CHECK (weekly_discount BETWEEN 0 AND 100)`, `CHECK (monthly_discount BETWEEN 0 AND 100)`, `CHECK (deposit_percentage BETWEEN 0 AND 100)`.
- 🔴 **V-41:** Define discount computation model explicitly in `pricing.ts` as a code comment (multiplicative vs additive). Add cross-field Zod `.refine()` to prevent combined discounts creating zero/negative rate.
- 🟡 **DB-16:** Add `updatedAt` timestamp to `roomTypePricing` — pricing changes must be auditable for financial compliance and dispute resolution.
- 🟡 **QA-11:** Add AC: "Save twice → only one row in `room_type_pricing`. Second save updates the existing row."
- 🟡 **QA-12:** Add AC: "Computed nightly rate after applying discounts cannot be zero or negative."
- 🟡 **QA-18:** Add i18n keys to `messages/en.json` + `messages/th.json`.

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

**⚠️ Review Notes**

- 🔴 **NR-10:** `host_id` is `host_profiles.id` — NOT `user.id`. Use `getHostProfileOrThrow(userId)` helper in both `update-property.ts` and `delete-property.ts`.
- 🔴 **NR-11/DB-15/QA-14:** Status transitions must be validated server-side. Host-accessible: `draft → pending_review` only. `active`/`suspended` are admin-only. Never apply a status from client input without checking current DB status first. Add AC: "Host cannot set `active`/`suspended` — returns validation error."
- 🔴 **V-45:** `delete-property.ts` must query all `storagePath` values from `property_photos` + `room_type_photos` and call `supabase.storage.remove([...paths])` BEFORE DB delete — otherwise Storage files are orphaned forever with ongoing costs.
- 🔴 **DB-08:** Hard delete is permanently blocked by completed bookings (FK restrict). Implement soft delete: `status = 'archived'` + `deletedAt = NOW()` for host-initiated deletion. Hard delete is admin-only.
- 🔴 **QA-05:** Add `actions/delete-property-photo.ts` to file list — needed to remove individual photos from a property listing.
- 🔴 **V-35:** Delete name-match confirmation is UX only — it provides no IDOR protection. Real authorization is `property.host_id = host_profiles.id WHERE user_id = auth.uid()`. Document this distinction clearly.
- 🟡 **QA-24:** Document `update-property.ts` validator strategy: create separate `validators/update-property.ts` using `.partial()` on the create schema, OR require all fields (full form reuse). Decide explicitly.
- 🟡 **QA-18:** Add i18n keys to `messages/en.json` + `messages/th.json`.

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

**⚠️ Review Notes**

- 🔴 **V-31/QA-30:** Client-submitted `storage_path` must NOT be trusted. Verify each path starts with `room-type-photos/{userId}/{roomTypeId}/` server-side before inserting into `room_type_photos`.
- 🔴 **QA-27:** Full ownership chain check: `room_type_id → room_types → properties → host_profiles.user_id = user.id` — both for signed URL issuance and photo deletion.
- 🔴 **V-43/QA-29:** Define `room-type-photos` bucket visibility policy. Recommend private bucket + signed read URLs.
- 🔴 **QA-25:** Add validator to `delete-room-type-photo.ts`: validate `photoId` as UUID + verify ownership chain before deletion.
- 🟡 **QA-20:** Move `get-room-type-photo-signed-url.ts` to `src/modules/host/queries/` — it is a read operation, not a mutation.
- 🟡 **V-39:** At signed URL issuance time, check `existing_photos + in_flight_urls (Redis counter) >= MAX_PHOTOS` to prevent rate-limit bypass accumulation.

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

**⚠️ Review Notes**

- 🔴 **QA-27:** Full ownership chain for both update and delete: `room_type_id → room_types → properties → host_profiles.user_id = user.id`.
- 🔴 **NR-10:** Use `getHostProfileOrThrow(userId)` helper — never use `user.id` as `host_id`.
- 🟡 **DB-21:** Add `updatedAt` timestamp + `set_updated_at` trigger to `room_types` if not already done in Task 5.
- 🟡 **QA-18:** Add i18n keys to `messages/en.json` + `messages/th.json`.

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

**⚠️ Review Notes**

- 🚫 **DB-04 BLOCKER:** EXCLUDE constraint uses inclusive bounds `'[]'` — change to `'[)'` (inclusive start, exclusive end) to match hospitality night-counting convention. Otherwise a season ending Dec 26 will not cover the night of Dec 26 for a check-out on Dec 27 (silent wrong-rate bug).
- 🔴 **V-36:** `delete-seasonal-pricing.ts` must verify full ownership chain: `seasonal_pricing → room_types → properties → host_profiles.user_id = user.id`. Plan only mentions ownership for create.
- 🔴 **NR-07:** Use `z.coerce.number()` for `nightly_rate` — FormData returns string.
- 🔴 **NR-19:** Catch `23P01` specifically: `import { DatabaseError } from "pg"`. Check `err instanceof DatabaseError && err.code === "23P01"`. Re-throw all other DB errors — do not silently swallow them as "date overlap".
- 🔴 **DB-09:** Add DB CHECK: `CHECK (nightly_rate > 0)` on `seasonal_pricing`.
- 🔴 **DB-04:** Add Zod: `endDate - startDate >= 1 day` to prevent same-day (zero-night) ranges.
- 🟡 **QA-15:** Add AC: "Only error code `23P01` returns overlap message. Other DB errors bubble up as generic server errors."
- 🟡 **NR-19:** Add i18n key `host.seasonalPricing.errors.overlappingDates` to both locale files.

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

**⚠️ Review Notes**

- 🚫 **QA-04 BLOCKER:** Route `/properties/[id]/calendar` conflicts with the data model — `availability` is keyed on `room_type_id`, not `property_id`. A property with multiple room types has no way to resolve which room type the calendar shows. Change route to `/properties/[id]/room-types/[roomTypeId]/calendar` OR add a room-type selector component and document the decision.
- 🚫 **NR-03 BLOCKER:** Calendar library likely accesses `window` at import → SSR crash. Wrap with `dynamic(() => import('./AvailabilityCalendar'), { ssr: false })` inside a Client Component.
- 🔴 **NR-18:** NEVER use `new Date("2026-04-15")` for Postgres `date` strings — parsed as UTC midnight, Thai timezone (UTC+7) shifts the date back 1 day, causing the host to block the wrong date. Use `new Date(dateString + "T00:00:00")` (local time) instead.
- 🔴 **DB-01:** `availableCount` and `status` must be updated together. Define decrement logic: `availableCount = totalUnits - COUNT(active bookings for that date)`. Add DB CHECK: `CHECK (NOT (status = 'booked' AND available_count > 0))`.
- 🔴 **V-34:** Batch update has no max date-range size — add Zod: `endDate - startDate <= 365 days`. Without this, a host can submit a 10-year range (thousands of DB writes in one action).
- 🔴 **QA-23:** Add `validators/availability.ts` to file list: validate `roomTypeId` (UUID), date(s) (ISO string), `status` (enum: available | blocked), batch size limit.
- 🔴 **QA-27:** Full ownership chain: `room_type_id → room_types → properties → host_profiles.user_id = user.id`.
- 🔴 **V-47:** `get-availability.ts` must require `startDate`/`endDate` params with Zod-enforced max 90-day window — do not return years of historical data in one query.
- 🟡 **QA-16:** Add AC: "Clarify which condition marks a date read-only: `status = 'booked'` vs `available_count = 0`. Document rule in a code comment."
- 🟡 **QA-21:** Move `get-availability.ts` to `src/modules/host/queries/` — it is a read operation.

---

#### Task 7: RLS Policies for Host Tables

**Difficulty:** 🟡 Medium
**GitHub Label:** sp3, backend

**Description:**
Write Row Level Security policies for all tables touched in SP3. RLS is the last line of defence — even if application code has a bug, the DB refuses unauthorized access. Moved to Sprint 4 to reduce SP3 scope and because all SP3 tables are stable by this point.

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
- [ ] Must be completed before any production deploy

**⚠️ Review Notes**

- 🚫 **QA-01 BLOCKER:** Migration file `0002_host_rls_policies.sql` may collide with Drizzle auto-generated `0002_*` since `0001_custom_constraints.sql` is NOT in the Drizzle journal. Use `0003_host_rls_policies.sql` OR register hand-written files in `_journal.json` before creating this file.
- 🔴 **V-32:** Do NOT use `FOR ALL` policy — it blocks guest SELECT entirely (guests see zero rows on the public site). Write explicit per-operation policies: `FOR INSERT WITH CHECK (...)`, `FOR UPDATE USING (...)`, `FOR DELETE USING (...)`, `FOR SELECT USING (host_id IN (...) OR status = 'active')`.
- 🔴 **V-42:** Availability `FOR UPDATE` policy must include `WITH CHECK (status != 'booked' AND source = 'platform')` — without this, a host can directly write `status = 'booked'`, bypassing the booking flow and faking occupancy.
- 🔴 **DB-18:** `propertyAmenities` RLS needs multi-hop ownership: `EXISTS (SELECT 1 FROM properties p JOIN host_profiles hp ON hp.id = p.host_id WHERE p.id = property_amenities.property_id AND hp.user_id = auth.uid())`. This pattern is also needed for `room_type_photos`, `room_type_pricing`, `seasonal_pricing`.
- 🟡 **QA-13:** Replace "verified manually" AC with: commit `scripts/test-rls.sql` that uses `SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claims" '{"sub":"<userId>"}';` to verify Host A cannot SELECT/UPDATE/DELETE Host B's rows.

---

## SP3 Review Findings (2026-04-05)

> Cross-cutting review of SP3 from three angles: **Security**, **Architecture**, and **Team Workflow**. Findings below should be addressed before or during implementation.

---

### Revised Sprint Split

Task 7 (RLS Policies) moved to Sprint 4 — SP3 scope was too heavy. DB schema is fully stable by Sprint 4, and this is still dev environment only. Must complete before any production deploy.

| Sprint 3 (6 tasks)  | Sprint 4 (6 tasks)        |
| ------------------- | ------------------------- |
| 1. Dashboard Shell  | 8. Edit Property          |
| 2. Property List    | 9. Room Type Photos       |
| 3. Create Property  | 10. Edit Room Type        |
| 4. Room Type List   | 11. Seasonal Pricing      |
| 5. Create Room Type | 12. Availability Calendar |
| 6. Base Pricing     | 7. RLS Policies           |

---

### Pre-SP3 Blockers (fix before any SP3 work begins)

#### B-01: proxy.ts does not verify user role

`getRequiredRole(pathname)` returns `"host"` but the proxy only checks `if (!user)` — it never queries `user_roles` to confirm the user actually has the host role. Any logged-in guest can access all `(host)` routes. The host layout does a secondary check, but the primary middleware layer is broken.

**Fix:** After confirming `user` exists, query `user_roles` or check JWT custom claims for the required role. Already flagged in `docs/security-guidelines.md`.

#### B-02: CSP missing OpenStreetMap tile domains

The Leaflet `LocationPicker` (Task 3) loads tiles from `https://{s}.tile.openstreetmap.org/`. The current CSP in `next.config.ts` does not include this domain in `img-src` or `connect-src`. Map tiles will be blocked.

**Fix:** Add `https://*.tile.openstreetmap.org` to `img-src` and `connect-src` in `next.config.ts`.

#### B-03: Upload rate limit key not wired

`RATE_LIMITS` includes `upload: { requests: 20, window: "5 m" }` but `getRateLimitKey()` has no path matching for upload routes. The rate limit is configured but never triggered. Additionally, server actions go through `/_next/action`, not the proxy — so rate limiting must also be enforced inside the server action itself.

**Fix:** Add upload path matching to `getRateLimitKey()` AND call `rateLimit(userId, "upload")` directly inside upload server actions.

#### B-04: Missing HSTS header

`next.config.ts` headers include CSP, nosniff, X-Frame-Options, and Referrer-Policy, but no `Strict-Transport-Security`.

**Fix:** Add `{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }`.

---

### Security Vulnerabilities

#### Critical

| ID   | Tasks | Vulnerability                                                                                                                                                                             | Mitigation                                                                                                                                                                   |
| ---- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V-02 | 3, 9  | **Storage path traversal via filename** — plan uses `{filename}` from client. Attacker could send `../../other-user/malicious.jpg` to overwrite another user's photos.                    | Never use client filename. Generate server-side: `${crypto.randomUUID()}.${ext}` where ext comes from detected MIME. Store original name in DB column if needed for display. |
| V-03 | 6     | **Combined discounts exceed 100%** — `weekly_discount` and `monthly_discount` validated independently (max 1.0 each). A host could set both to 0.99, making the effective price negative. | Add Zod `.refine()`: `weekly_discount + monthly_discount <= 1.0`. Add DB CHECK constraint. Clarify business rule: apply only ONE discount (weekly OR monthly), not both.     |

#### High

| ID   | Tasks | Vulnerability                                                                                                                                                 | Mitigation                                                                                                                                                      |
| ---- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V-04 | 3, 9  | **No maximum photo count** — rate limit exists but no cap on total photos per entity. Storage cost DoS over time.                                             | Enforce max count per entity (e.g., 20 per property, 10 per room type). Check `COUNT(*)` before allowing upload.                                                |
| V-05 | 3, 9  | **Polyglot file attack** — valid magic bytes but embedded HTML/JS payload.                                                                                    | Re-encode all uploads with `sharp` (strips non-image payloads + EXIF data). Set `contentType` explicitly from detected MIME when uploading to Supabase Storage. |
| V-06 | 3     | **Slug enumeration + race condition** — probing slugs reveals draft/pending properties. Two concurrent requests with same slug can race past app-level check. | Append random suffix: `my-hotel-abc123` via `nanoid(6)`. Catch DB unique constraint `23505` and retry with new suffix. Never reveal property status in error.   |
| V-09 | 12    | **TOCTOU race in availability** — no row locking between read and modify. Guest booking + host blocking can race.                                             | Use `SELECT ... FOR UPDATE` within serializable transaction. Lock entire date range atomically for batch operations.                                            |
| V-10 | 3     | **PostGIS lat/lng bounds not validated** — any numeric value accepted.                                                                                        | Zod: `latitude: z.number().min(-90).max(90)`, `longitude: z.number().min(-180).max(180)`. Consider tighter Thailand bounds: lat 5-21, lng 97-106.               |

#### Medium

| ID   | Tasks | Vulnerability                                                                                                                                   | Mitigation                                                                                                                                                                          |
| ---- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V-11 | 3, 9  | **File loaded into memory before size check** — 100MB+ file fully buffered before rejection.                                                    | Check `file.size` BEFORE `file.arrayBuffer()`. Configure `serverActions: { bodySizeLimit: '12mb' }` in `next.config.ts`.                                                            |
| V-12 | 6, 11 | **Nightly rate minimum too low** — `min 1` allows 1 THB/night (money laundering, review gaming).                                                | Set business minimum: 100 THB or 3 USD depending on currency.                                                                                                                       |
| V-14 | 7     | **Guest SELECT policies missing for dependent tables** — guest can SELECT active properties but cannot see their translations, photos, pricing. | Add `FOR SELECT USING (property_id IN (SELECT id FROM properties WHERE status = 'active'))` to every dependent table.                                                               |
| V-15 | 7, 12 | **RLS does not enforce `source`/`status` on availability** — app-layer restriction only.                                                        | RLS UPDATE policy: `USING (source = 'platform' AND status != 'booked')` in addition to ownership check.                                                                             |
| V-16 | All   | **No audit logging** for property/pricing CRUD.                                                                                                 | Insert audit records in: `create-property`, `update-property`, `delete-property`, `upsert-base-pricing`, `create/delete-seasonal-pricing`, `update-availability`.                   |
| V-17 | 8     | **Delete property without checking active bookings** — FK `onDelete: 'restrict'` will throw 500.                                                | Query active bookings first. If any exist, block deletion with user-friendly message. Catch FK error `23503` as safety net.                                                         |
| V-18 | 8     | **No state machine for property status** — host can skip `pending_review`, set `active` directly, or override admin `suspended`.                | Strict state machine: host may only `draft → pending_review` and `draft/active → archived`. Admin-only: `pending_review → active`, `active ↔ suspended`. Validate in server action. |

#### Low

| ID   | Tasks | Vulnerability                                                | Mitigation                                                                                  |
| ---- | ----- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| V-22 | 3, 9  | EXIF data leakage (GPS, camera serial) in uploaded photos.   | Re-encode with `sharp` (also solves V-05). `sharp(buffer).rotate().toBuffer()` strips EXIF. |
| V-23 | 3, 5  | No Turnstile on property/room-type creation — bot spam risk. | Add Turnstile verification or rate-limit to 10 creations/hour/user.                         |
| V-24 | 7     | `audit_log` table not in Task 7 RLS scope.                   | Add INSERT-only policy for authenticated users, admin-only SELECT.                          |

---

### Architecture Improvements

#### Must Fix

| ID   | Tasks         | Issue                                                                                                                                     | Fix                                                                                                                                                                                                          |
| ---- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A-01 | All mutations | **No `revalidatePath()` in any server action** — Server Components serve stale data after mutations until hard refresh.                   | Every mutation action must call `revalidatePath()` for affected routes. Add to acceptance criteria of every task.                                                                                            |
| A-02 | All pages     | **No `loading.tsx` or `error.tsx`** in any host route segment.                                                                            | Add both to: `dashboard/`, `properties/`, `properties/[id]/room-types/`, `properties/[id]/room-types/[roomTypeId]/pricing/`, `properties/[id]/calendar/`.                                                    |
| A-03 | 3             | **PostGIS write strategy undocumented** — Drizzle has `geometry()` but it does NOT support `GEOGRAPHY`. Developer will waste time trying. | Use raw `sql` helper within the same transaction: `sql\`UPDATE properties SET location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography WHERE id = ${id}\``. Document this decision for the team. |

#### Should Fix

| ID   | Tasks       | Issue                                                                                                                                                                                                         | Fix                                                                                                                                                                                            |
| ---- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A-04 | 3, 9        | **Photo upload duplicated** — two identical components (`PropertyPhotoUpload`, `RoomTypePhotoUpload`) with same validation logic. Magic-byte validation code (~80 lines) already exists in `updateAvatar.ts`. | Extract shared `PhotoUploader` component in `src/modules/host/components/`. Extract `validateAndUploadImage()` utility from `updateAvatar.ts` into `src/shared/lib/storage/validate-image.ts`. |
| A-05 | 3, 5, 8, 10 | **No `BilingualInput` component** — every form with `_translations` table will duplicate locale tab/side-by-side UI.                                                                                          | Create `BilingualInput` in `src/modules/host/components/` — accepts field name, renders TH/EN tab switcher. Promote to `src/shared/` if reused outside host module.                            |
| A-06 | All actions | **Server action return types inconsistent** — `register-user.ts` returns no field errors, `updateProfile.ts` returns `fieldErrors`.                                                                           | Standardize on `updateProfile.ts` pattern: `.safeParse()` + `fieldErrors` via `parsed.error.flatten().fieldErrors`.                                                                            |
| A-07 | 2, 4        | **N+1 risk in list pages** — naive implementation fetches properties then loops for translations and photos.                                                                                                  | Use single JOIN: `properties LEFT JOIN property_translations ON (id, locale) LEFT JOIN property_photos ON (id) WHERE sort_order = 0`. State explicitly in task descriptions.                   |
| A-08 | 2, 4        | **No translation fallback** — if a locale row is missing (draft saved with one language only), property appears nameless.                                                                                     | Query: `WHERE locale = $locale OR locale = 'th'` with preference for requested locale. Or require both locales at creation time.                                                               |
| A-09 | 3, 9        | **`thumbnailUrl` column exists** in schema but plan does not address thumbnail generation.                                                                                                                    | Use `next/image` optimization (simplest). Store same URL for both `url` and `thumbnailUrl`. `next/image` handles sizing at serve time.                                                         |

---

### Team Workflow: 3 Developers, Zero Blocking

#### Task Assignment

| Phase       | Dev A (strongest)                                       | Dev B                                          | Dev C                                      |
| ----------- | ------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------ |
| **Day 1**   | **Task 1** (scaffold) — MUST merge by EOD               | **Task 7** (RLS, pure SQL, no dependency)      | Prep: review schema, study settings module |
| **Day 2-3** | **Task 3a** (PropertyForm + action, no photos/map)      | **Task 5** (Create Room Type)                  | **Task 2** (Property List)                 |
| **Day 3-4** | **Task 3b** (LocationPicker) + **3c** (AmenitiesPicker) | **Task 6** (Base Pricing, after Task 5 merges) | **Task 4** (Room Type List)                |
| **Day 5-6** | **Task 3d** (Photo Upload)                              | Task 7 finalize + PR reviews                   | PR reviews + integration testing           |
| **Day 7**   | Buffer — bug fixes, final merges                        |                                                |                                            |

#### Why This Assignment Works

- **Dev A takes Task 1 + Task 3:** Task 1 is the foundation everyone depends on — the person who builds it understands the module structure best, so they naturally take the hardest task (Task 3). Task 3 is split into 4 sub-PRs so partial work can merge early.
- **Dev B takes Task 5 + 6 + 7:** Room type form is a simpler version of property form (no map, no photos, no amenities). Task 6 naturally follows Task 5 (pricing needs a room type). Task 7 (RLS) is pure SQL — Dev B works on it during any downtime or review waiting.
- **Dev C takes Task 2 + 4 (both Easy):** Finishes quickly and becomes the primary PR reviewer, unblocking the other two. Dev C is the "review bottleneck solver."

#### Breaking Up Task 3 (Create Property)

Task 3 is the single biggest risk. Split into 4 independent sub-PRs:

| Sub-PR | Scope                                                                                                  | Est.     |
| ------ | ------------------------------------------------------------------------------------------------------ | -------- |
| 3a     | PropertyForm (basic fields + bilingual) + `create-property` action + Zod validator. No photos, no map. | 2 days   |
| 3b     | `LocationPicker` (Leaflet) + integrate with PropertyForm                                               | 1 day    |
| 3c     | `AmenitiesPicker` + `get-amenities` query                                                              | 0.5 day  |
| 3d     | `PropertyPhotoUpload` + `upload-property-photo` action + Supabase Storage                              | 1.5 days |

Benefits: partial merges unblock testing; smaller PRs = faster reviews; photo upload (riskiest part) isolated from core form.

#### Merge Conflict Prevention

| File                | Problem                                                     | Solution                                                                                                                                                                                                                                                                           |
| ------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `host/index.ts`     | Every task adds exports                                     | Organize in alphabetical sections (actions, components, queries, validators) with blank lines. Conflicts are purely additive — keep both lines when rebasing.                                                                                                                      |
| `host/types.ts`     | Multiple tasks add types                                    | Keep types in the action/query file where they are used. Only move to `types.ts` when shared across files.                                                                                                                                                                         |
| `messages/*.json`   | Every task adds i18n keys; JSON merge conflicts are painful | **Namespace by task:** `host.sidebar.*` (Task 1), `host.dashboard.*` (Task 1), `host.propertyList.*` (Task 2), `host.createProperty.*` (Task 3), `host.roomTypeList.*` (Task 4), `host.createRoomType.*` (Task 5), `host.pricing.*` (Task 6). Each dev only edits their namespace. |
| `(host)/layout.tsx` | Task 1 creates it; others might add sidebar links           | Only Task 1 touches layout in Sprint 3. Sidebar links are generic (`/properties`, `/calendar`, `/payouts`) — no changes needed as pages are added.                                                                                                                                 |

#### PR Review Protocol

| Author | Primary Reviewer | Backup |
| ------ | ---------------- | ------ |
| Dev A  | Dev C            | Dev B  |
| Dev B  | Dev A            | Dev C  |
| Dev C  | Dev B            | Dev A  |

- Max review turnaround: **4 hours**
- All PRs must pass `pnpm build` before review
- Every dev rebases on `feat/sub-project-3` at least daily

#### Branch Strategy

```
main
 └── feat/sub-project-3              ← integration branch
      ├── feat/host-dashboard         ← Task 1 (Dev A)
      ├── feat/host-rls               ← Task 7 (Dev B)
      ├── feat/property-list          ← Task 2 (Dev C)
      ├── feat/create-property        ← Task 3 (Dev A, 4 sub-PRs)
      ├── feat/create-room-type       ← Task 5 (Dev B)
      ├── feat/room-type-list         ← Task 4 (Dev C)
      └── feat/base-pricing           ← Task 6 (Dev B)
```

All feature branches branch from and PR into `feat/sub-project-3`. After all Sprint 3 tasks merge, one final PR merges `feat/sub-project-3` into `main`.

---

## Design Gap Analysis & Deferred Decisions

> Findings from comparing this roadmap against `docs/superpowers/specs/2026-03-26-hotel-booking-platform-design.md` (reviewed 2026-04-12).
> Three gaps were identified: one schema fix applied immediately, two features deferred with rationale below.

---

### FIX-01 — `availability.status`: Remove `'booked'` value ✅ Fixed

**Status:** Schema fixed on 2026-04-12. Run `pnpm db:generate && pnpm db:push` (dev) or `pnpm db:migrate` (prod) to apply.

**What was wrong:**
The implementation schema had `status enum(['available', 'blocked', 'booked'])`, but the design spec only defines `'available'` and `'blocked'`. The `'booked'` value was added incorrectly.

**Why `'booked'` is wrong:**
RoomDee uses a count-based availability model — `available_count` tracks how many units are free. When a Guest books a room, the system decrements `available_count`, not flips a status. This means:

- A room type with 50 units stays `status = 'available'` even after 49 bookings — until `available_count = 0`
- `status = 'blocked'` is only used when a Host manually blocks dates (e.g. maintenance, personal use)
- A `'booked'` status only works correctly for single-unit properties (condos) and breaks hotel logic entirely

**Fix applied:**
`src/shared/db/schema/availability.ts` — enum changed from `["available", "blocked", "booked"]` to `["available", "blocked"]`.

**Impact on Task 12 (Availability Calendar):**
Calendar must display `available_count` to determine if a date is "full" — do NOT check `status === 'booked'`. A date is considered fully booked when `available_count === 0`, regardless of status.

---

### DEFERRED-01 — `(host)/bookings` → Deferred to SP5

**Decision:** Host booking management page is NOT in scope for SP3/SP4. Deferred to SP5 (Booking System).

**What this page does:**
Hosts need a dedicated page to view and respond to booking requests for their properties — especially critical for properties with `booking_mode = 'request'` where the Host must approve or reject before payment is collected.

Without this page, a Host has no way to:

- See incoming booking requests
- Approve or reject `request`-mode bookings
- View the booking status timeline (pending → confirmed → checked_in → completed)

**Why deferred:**
This page reads from the `bookings` table, which requires the full Booking System (SP5) to be built first. There is nothing to display until booking creation flows exist. Building the UI shell now with no data would deliver zero user value.

**Dependency chain:**

```
SP3/SP4: Property setup (create property, room types, pricing, availability)
  → SP5: Booking System (create-booking action, booking state machine, approval flow)
    → SP5: (host)/bookings/page.tsx  ← unblocked here
```

**Note for SP5 scope:** When implementing host bookings, include:

- Booking list with filter by status (pending_approval / confirmed / completed / cancelled)
- Approve / Reject actions for `booking_mode = 'request'` properties
- Booking detail drawer/modal with guest info and dates

---

### DEFERRED-02 — `(host)/payouts` → Deferred to SP5/SP6

**Decision:** Host payout history page is NOT in scope for SP3/SP4. Deferred to SP5 or SP6 depending on when the Payment System is implemented.

**What this page does:**
Hosts need visibility into how much money they have earned, which bookings have been paid out, and the status of each payout transfer (pending / processing / completed / failed).

**Why deferred:**
This page reads from the `payouts` and `transactions` tables, which only have data after the Payment System is operational. No payment flow exists yet — building the UI now would show an empty shell with no value.

**Dependency chain:**

```
SP5: Booking System (confirmed bookings trigger payment collection)
  → SP6: Payment System (Opn / Stripe charge, payout scheduling)
    → SP6: (host)/payouts/page.tsx  ← unblocked here
```

**Note for SP5/SP6 scope:** When implementing host payouts, include:

- Payout list with date range filter
- Per-payout breakdown: which bookings are included, gross amount, commission deducted, net amount
- Payout status badge (pending / processing / completed / failed)
- Link to Opn Connect or Stripe Connect dashboard for banking details
