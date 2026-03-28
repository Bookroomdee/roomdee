# RoomDee Codebase Guide

> A thorough reference for new team members explaining what every major piece of code does, why it was written that way, and how the project fits together as a system.

---

## Table of Contents

1. [Why We Built It This Way — Architecture Philosophy](#1-why-we-built-it-this-way--architecture-philosophy)
2. [Project Structure](#2-project-structure)
3. [Environment & Configuration](#3-environment--configuration)
4. [Database Layer](#4-database-layer)
5. [Infrastructure Libraries](#5-infrastructure-libraries)
6. [Internationalisation (i18n)](#6-internationalisation-i18n)
7. [Middleware & Security](#7-middleware--security)
8. [Shared Validators](#8-shared-validators)
9. [App Structure & Routing](#9-app-structure--routing)
10. [Key Patterns & Conventions](#10-key-patterns--conventions)

---

## 1. Why We Built It This Way — Architecture Philosophy

RoomDee is a two-sided marketplace for hotel and short-stay property bookings in Thailand. The architecture reflects three guiding principles chosen at the start of the project:

### Principle 1: Ship fast, stay safe

We are an early-stage product with a small team (1–3 developers). The architecture must let us move quickly without incurring technical debt that will cripple us later. We chose a **monolithic Next.js application with strict internal module boundaries** rather than microservices or a multi-repo monorepo.

The reasoning: microservices require dedicated DevOps effort and dramatically increase operational complexity. With 1–3 developers, every hour spent managing infrastructure is an hour not spent building product. When the business grows and specific modules genuinely need to scale independently, the internal module boundaries make extraction mechanical rather than architectural.

### Principle 2: Handle real money with defence in depth

This platform processes real payments in Thai Baht and USD. A bug that allows double-booking, a negative payment amount, or unauthorised access to financial data would have immediate, real-world consequences. Every request passes through multiple independent layers of protection:

1. Middleware — route-level authentication and rate limiting
2. Zod validation — every piece of user input is validated at runtime before it touches business logic
3. Server-side ownership checks — "does this user actually own the resource they are mutating?"
4. Row Level Security in Postgres — database-level access control that cannot be bypassed even if application code has a bug

No single layer is trusted unconditionally.

### Principle 3: Design for the Thai market first

The default locale is Thai (`th`), the default currency is Thai Baht (`THB`), and the primary payment provider is Opn Payments (formerly Omise) because it supports PromptPay — the QR-code bank transfer method used by the majority of Thai online shoppers. Stripe handles international cards as a secondary provider. The two-provider model was a deliberate choice; neither alone covers both use cases well enough.

---

## 2. Project Structure

```
hotel-booking/
├── app/                          # Next.js App Router pages and layouts
│   ├── layout.tsx                # Root layout (shell only — no HTML wrapper)
│   └── [locale]/                 # All pages live under a locale segment
│       ├── layout.tsx            # Locale layout — renders <html lang="...">
│       ├── (auth)/               # Route group: login, register, callback
│       ├── (guest)/              # Route group: homepage, search, property, booking
│       ├── (host)/               # Route group: host dashboard, properties, payouts
│       └── (admin)/              # Route group: admin panel
├── src/
│   ├── config/                   # Environment variable schemas and app constants
│   ├── shared/
│   │   ├── db/                   # Drizzle ORM: client, schema, migrations, seed
│   │   ├── lib/                  # Infrastructure wrappers (Supabase, Redis, logger, i18n)
│   │   ├── middleware/           # Auth and rate-limit helpers (used by proxy.ts)
│   │   ├── types/                # Shared TypeScript types and const arrays
│   │   └── validators/           # Shared Zod schemas
├── proxy.ts                      # Root Next.js middleware (runs on every request)
├── drizzle.config.ts             # Drizzle Kit configuration
├── next.config.ts                # Next.js configuration (wraps next-intl plugin)
├── messages/                     # i18n translation files (en.json, th.json)
└── docs/                         # Project documentation
```

**Why this layout?**

Everything used in more than one place lives under `src/shared/`. Features that belong to a specific domain (e.g., bookings, properties) will live in `src/modules/<domain>/` as the project grows. The `app/` directory is deliberately thin — it wires layouts and pages together but contains no business logic.

The root `proxy.ts` file is the single entry point for all HTTP traffic before it reaches the Next.js router. This is the Next.js 16 convention for the middleware file.

---

## 3. Environment & Configuration

### `src/config/env.server.ts`

```typescript
const serverEnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  UPSTASH_REDIS_REST_URL: z.string().url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  CRON_SECRET: z.string().min(1),
  // ... optional feature flags
});

export const serverEnv = serverEnvSchema.parse(process.env);
```

This file validates all server-side environment variables using Zod at module load time. If a required variable is missing or malformed, `serverEnvSchema.parse(process.env)` throws immediately — the application will not start in production with a misconfigured environment. This is far preferable to discovering a missing env var at runtime when a user tries to check out.

**Why Zod here instead of just accessing `process.env` directly?**

TypeScript does not know whether `process.env.DATABASE_URL` is a string or `undefined` at runtime. Using `.parse()` converts untyped `process.env` access into a fully-typed object. After this call, `serverEnv.DATABASE_URL` is guaranteed to be a non-empty string — no `!` assertion needed, no `undefined` guards.

**Required vs optional split**

The five required variables (`DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `CRON_SECRET`) are the minimum needed for core functionality. Payment providers, email, image hosting, and bot protection are marked optional so that a developer can run the app locally without needing API keys for every third-party service.

### `src/config/env.client.ts`

Client-side validation uses a different pattern: only variables prefixed with `NEXT_PUBLIC_` are included, and the schema is parsed from an explicit object rather than directly from `process.env`. This is because Next.js inlines `NEXT_PUBLIC_` variables at build time — passing the explicit object makes the bundler's static analysis work correctly.

**Critical security boundary:** `SUPABASE_SERVICE_ROLE_KEY` is only in `env.server.ts`. The service role key bypasses Row Level Security entirely — it must never reach the browser. The anon key in `env.client.ts` has only the permissions granted by RLS policies.

### `src/config/constants.ts`

Business-rule constants that are referenced across multiple modules:

| Constant                      | Value      | Rationale                                         |
| ----------------------------- | ---------- | ------------------------------------------------- |
| `DEFAULT_LOCALE`              | `"th"`     | Platform targets Thai market first                |
| `DEFAULT_CURRENCY`            | `"THB"`    | Thai Baht is primary currency                     |
| `DEFAULT_COMMISSION_RATE`     | `0.15`     | 15% platform fee, per-host overridable            |
| `CHECKOUT_LOCK_TTL_SECONDS`   | `900`      | 15 minutes: long enough for PromptPay payment     |
| `PAYOUT_HOLD_HOURS`           | `48`       | Hold before releasing funds to host               |
| `HOST_APPROVAL_TIMEOUT_HOURS` | `24`       | Hosts must respond to booking requests within 24h |
| `MAX_UPLOAD_SIZE_BYTES`       | `10485760` | 10 MB per image                                   |

The 15-minute checkout lock is longer than typical because PromptPay payments (QR code bank transfers) can take minutes to complete. If the lock were only 5 minutes, a guest could finish the QR payment only to find the room is now available to another buyer.

---

## 4. Database Layer

### Connection: `src/shared/db/index.ts`

```typescript
const client = postgres(connectionString, { prepare: false });
export const db = drizzle(client, { schema });
```

`prepare: false` is not optional — it is required when connecting through Supabase's PgBouncer connection pooler in transaction mode. PgBouncer in transaction mode does not maintain persistent connections per client, so PostgreSQL prepared statements (which are session-scoped) will not work. Omitting this flag causes cryptic errors in production.

Drizzle is initialised with the full schema object so that relational query helpers (`.query.users.findMany(...)` style) can resolve relations automatically.

### Why Drizzle ORM instead of Prisma?

Prisma is the more popular choice, but it generates its own query engine binary and has documented limitations with advanced PostgreSQL features including PostGIS geometry columns and `EXCLUDE` constraints. Drizzle produces SQL extremely close to what you would write by hand, exposes raw SQL escape hatches via `sql` tagged template literals, and adds negligible overhead. Given that this application relies on PostGIS for geo-spatial property search, Drizzle was the more pragmatic choice.

---

### Schema Design Decisions

#### Why a `_translations` table pattern instead of JSON columns?

Property names, descriptions, and addresses exist in both Thai and English. The translations table pattern (`property_translations`, `room_type_translations`, `amenity_translations`) separates localised content from structural data. This allows:

- Clean indexing of each locale's text for full-text search (see the GIN indexes in the migration)
- Adding a third locale (e.g., Chinese) with only a new row — no schema change
- Querying a single locale efficiently with a `WHERE locale = 'th'` clause

The alternative — a JSONB column like `{ "th": "...", "en": "..." }` — is fine for small datasets but becomes unwieldy to index and query as content grows.

#### Why `userRoles` as a join table instead of a single `role` column on users?

A user can hold multiple roles. A property owner browsing for another stay is simultaneously a host and a guest. Admins may also make bookings. A join table with composite primary key `(user_id, role)` models this naturally. Checking "does this user have the host role?" is a simple `EXISTS` query.

The alternative — an array column on `users` — works in Postgres but is awkward to query and index, and Drizzle's type support for Postgres array columns is less mature.

#### Why `commissionRate` stored as text on `host_profiles`?

Postgres `NUMERIC` is the correct type for money, but Drizzle's TypeScript representation of `NUMERIC` is `string` (because JavaScript's `number` type cannot represent arbitrary precision decimals). Rather than pretend it is a number in TypeScript, the field is stored and typed as text. The application parses it with `parseFloat()` or `Decimal.js` when needed. This avoids silent floating-point rounding errors in commission calculations.

---

### Table Group: Users & Auth

**`users`** — The application's user table. The `id` is a UUID that matches the user's ID in Supabase Auth — there is no separate foreign key, the IDs are the same by convention. This makes it trivial to look up a user's application data given their auth session.

**`user_roles`** — Assigns roles (`guest`, `host`, `admin`) to users. A user starts as a guest. Upgrading to host creates a `host_profiles` row and adds a `host` role here.

**`host_profiles`** — Extended data for hosts: business name, tax ID (application-level encrypted), and connect IDs for both payment providers. The `opn_connect_id` and `stripe_connect_id` are the payout destination identifiers for each provider — Opn and Stripe store the actual bank account details, we only store the reference.

---

### Table Group: Properties

**`properties`** — The core listing record. Holds configuration (booking mode, payment policy, cancellation policy) but not the translatable content. Two notable columns:

- `slug` — a human-readable URL identifier (`beach-villa-pattaya`). This is better for SEO than UUIDs in URLs and makes URLs shareable.
- `channexPropertyId` — optional reference to a Channex channel manager record. Channex is used to sync availability with OTAs (Booking.com, Agoda, etc.).
- `latitude`/`longitude` — stored as text in the Drizzle schema because Drizzle does not natively support PostGIS geometry types. The migration SQL adds a proper `GEOGRAPHY(POINT, 4326)` column named `location` and creates a GIST spatial index on it. Geo queries use the `location` column via raw SQL; lat/lng text columns exist to support the Drizzle schema until a full PostGIS adapter is available.

**`propertyTranslations`** — Localised name, description, address, city, and province. Combined GIN full-text search indexes are created on these columns in the migration.

**`propertyPhotos`** — References to images in Supabase Storage. Both a full URL and a thumbnail URL are stored because thumbnail generation happens at upload time and the URL does not follow a predictable pattern.

**`amenities`** and **`amenityTranslations`** — A normalised lookup table of amenity types (Wi-Fi, pool, parking, etc.) with translations. Seeded via `seed.ts` so every environment starts with the same amenity catalogue.

**`propertyAmenities`** — Many-to-many join between properties and amenities.

---

### Table Group: Room Types & Pricing

**`roomTypes`** — A property has one or more room types. `totalUnits` is the inventory count for that type. A boutique hotel might have one room type (`Deluxe Room`) with `totalUnits = 8`. A resort might have three types. This model handles both hotels (many units per type) and condos/houses (one type, one unit) without separate schemas.

**`roomTypePricing`** — The base nightly rate and discount percentages for weekly and monthly stays. The `unique()` constraint on `roomTypeId` enforces one pricing row per room type.

**`seasonalPricing`** — Date-ranged pricing overrides. An `EXCLUDE USING GIST` constraint (added via migration SQL) prevents overlapping date ranges for the same room type at the database level. This is not expressible in Drizzle's schema DSL — it requires the PostgreSQL `btree_gist` extension and raw SQL.

**`pricingSuggestions`** — AI-generated or algorithmically-computed rate suggestions for hosts. Hosts can accept or dismiss them. This is a future-facing table; the suggestion generation cron job is planned for a later sprint.

---

### Table Group: Availability

**`availability`** — One row per room type per calendar date. `availableCount` represents units available on that date. The `UNIQUE(room_type_id, date)` constraint (added via migration) prevents duplicate records. `availableCount >= 0` is enforced by a check constraint — the database will reject any update that would produce negative availability, providing the final guard against overbooking.

The `source` column distinguishes records managed by the platform from those synced in from Channex. When Channex pushes an availability update, those records are marked `channex` and the platform's own updates are not overwritten.

---

### Table Group: Bookings & Payments

**`bookings`** — The central booking record. It snapshots the booking mode, cancellation policy, and payment policy at creation time. This is intentional: if a host later changes their cancellation policy, existing bookings must not be affected. The `appliedPromotion` JSONB column stores a snapshot of the promotion terms for the same reason — if a promo code is later changed or deleted, the original terms are preserved on the booking.

The `check("check_out_after_check_in", ...)` constraint is a belt-and-suspenders defence. Zod validates this at the application layer; the database constraint ensures it cannot be violated even through direct SQL or a bug in the application.

**`paymentSchedule`** — Supports the `deposit` and `monthly` payment policies by creating a schedule of due-dated payment milestones. A `full_upfront` booking has one row; a monthly-pay booking has N rows, one per instalment.

**`transactions`** — Every charge, refund, and deposit against a payment provider. The `idempotencyKey` unique constraint prevents double-charging: if a webhook fires twice or a network retry triggers the same charge, the second insert fails with a unique violation rather than creating a duplicate charge. The `UNIQUE(provider, provider_event_id)` constraint (migration SQL) similarly deduplicates webhook events.

**`payouts`** — After a booking completes (guest checks out), a payout is created in `hold` status until `holdUntil` passes (48 hours, defined by `PAYOUT_HOLD_HOURS`). A cron job processes held payouts by calling the appropriate payment provider's payout API. Splitting payouts from transactions cleanly separates the guest-charges concern from the host-payments concern — they have different failure modes, different retry strategies, and may involve different providers.

**Why the circular dependency between `transactions`/`payouts` and `bookings`?**

`transactions.bookingId` references `bookings.id`, but `bookings` also references `transactions` (via `paymentSchedule.transactionId`). Drizzle schema files cannot express this mutual reference without circular imports. The solution is to define `bookingId` in `transactions` without a Drizzle-level FK declaration, then add the actual foreign key constraint via raw SQL in the migration file. This is documented in the schema comments.

---

### Table Group: Reviews & Conversations

**`reviews`** — One review per booking (`UNIQUE` on `bookingId`). Reviews are always tied to a completed stay — no anonymous or pre-stay reviews are possible. The `isVisible` flag allows admin moderation without deletion.

**`conversations`** and **`messages`** — The messaging system. A conversation can exist before a booking (pre-booking inquiry, `bookingId IS NULL`) or be linked to an active booking. This handles both pre-sale questions and post-booking communication in a single model. `readAt IS NULL` indicates an unread message, avoiding a separate `read_receipts` table.

---

### Table Group: Audit Log

**`auditLog`** — An append-only record of every significant action on the platform. `entityType` and `entityId` form a polymorphic reference (e.g., `entityType = 'booking'`, `entityId = <uuid>`). The `oldValue` and `newValue` JSONB columns capture state before and after a change. These records must never be modified or deleted — they are the authoritative paper trail for dispute resolution and financial auditing.

---

### Custom SQL Migration: `0001_custom_constraints.sql`

Drizzle's schema DSL covers approximately 90% of what PostgreSQL supports. The remaining 10% — PostGIS geometry columns, GIN full-text search indexes, `EXCLUDE` constraints, trigram indexes, and circular foreign keys — must be expressed in raw SQL. Rather than scattering these across the codebase, they are consolidated in a single migration file.

Key contents:

- **PostGIS `location` column** — Added with `GEOGRAPHY(POINT, 4326)` type, enabling ST_DWithin and ST_Contains geo queries. SRID 4326 is standard WGS 84 (the coordinate system used by GPS and most mapping services).
- **Unique constraints on translation tables** — `UNIQUE(property_id, locale)` ensures one translation per locale per entity.
- **`EXCLUDE USING GIST` on `seasonal_pricing`** — Uses PostgreSQL range types and the `btree_gist` extension to prevent overlapping date ranges for the same room type at the database level.
- **Full-text search indexes** — `GIN(to_tsvector('english', ...))` for English content, `GIN(to_tsvector('simple', ...))` for Thai (Thai text is not tokenised by PostgreSQL's language-specific dictionaries; `simple` treats each character sequence as a token, which is acceptable for exact-match and prefix search).
- **Trigram index** on city/province — Supports fast partial-string search (`LIKE '%phuket%'`) using the `pg_trgm` extension.
- **`update_updated_at` trigger** — Automatically maintains `updated_at` timestamps on `users`, `properties`, and `bookings`. This removes the responsibility from application code, which could forget to set it on a direct SQL update.

---

### Seed Data: `src/shared/db/seed.ts`

Seed populates the `amenities` and `amenityTranslations` tables with a fixed catalogue of 12 amenities in both English and Thai. Using `onConflictDoNothing()` makes the seed idempotent — safe to run repeatedly without duplicating data. The amenity catalogue is normalised (not hard-coded per property) so that UI filtering ("show all properties with Wi-Fi") can query the join table efficiently.

---

## 5. Infrastructure Libraries

### Supabase Clients — Why Three Different Ones?

The project has three separate Supabase client factory functions. This is the official pattern from the Supabase SSR documentation and it exists because Supabase Auth stores sessions in HTTP cookies, and cookie access works differently in three different Next.js contexts.

#### `src/shared/lib/supabase/client.ts` — Browser Client

```typescript
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
```

Used in Client Components (`"use client"` files). `createBrowserClient` from `@supabase/ssr` reads and writes cookies using browser APIs (`document.cookie`). This is the client for interactive features: auth state changes, real-time subscriptions, and mutations triggered by user interaction.

#### `src/shared/lib/supabase/server.ts` — Server Client

```typescript
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(/* ... */, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(cookiesToSet) {
        try { /* set cookies */ }
        catch { /* ignore: called from Server Component */ }
      },
    },
  });
}
```

Used in Server Components and Route Handlers. The `cookies()` function from `next/headers` provides access to the request's cookie jar. The `setAll` method wraps cookie writes in a try/catch because Server Components are read-only by design — if Supabase tries to refresh the session token from a Server Component, the write would throw. Swallowing that error is intentional: session refresh happens in middleware instead (see below).

#### `src/shared/lib/supabase/proxy.ts` — Middleware Client

```typescript
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const supabase = createServerClient(/* ... */, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(cookiesToSet) {
        /* write to both request and response */
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(/* ... */);
      },
    },
  });
  await supabase.auth.getUser(); // refreshes the session token
  return supabaseResponse;
}
```

Used exclusively in the middleware (`proxy.ts`). Middleware has access to `NextRequest` and `NextResponse`, not the `next/headers` cookie store. The `setAll` implementation must write cookies to both the incoming request object (so downstream middleware and server components see the updated session) and the outgoing response (so the browser receives the updated token). The call to `supabase.auth.getUser()` is the session refresh — it validates the current token and silently issues a new one if it is close to expiry.

**Why call `getUser()` on every request?** Supabase Auth uses short-lived JWTs. Without refreshing, a session will expire mid-session and the user will be unexpectedly logged out. The middleware handles this transparently.

---

### Redis: `src/shared/lib/redis.ts`

```typescript
export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});
```

Upstash Redis is accessed via a REST API rather than a persistent TCP connection. This is important for serverless deployments (Vercel Edge Functions, Vercel Serverless Functions) where persistent TCP connections cannot be held between requests. The `@upstash/redis` client converts every Redis command into an HTTPS request to Upstash's REST endpoint.

The Redis instance is used for:

1. **Rate limiting** — Upstash Ratelimit sliding window algorithm (see middleware section)
2. **Checkout locks** — Atomic SETNX with 15-minute TTL prevents two guests checking out the same room simultaneously
3. **Search result caching** (planned) — Cache search results by query fingerprint for 5 minutes

---

### Logger: `src/shared/lib/logger.ts`

```typescript
export const logger = pino({
  level: process.env.NODE_ENV === "production" ? "info" : "debug",
  ...(process.env.NODE_ENV !== "production" && {
    transport: { target: "pino-pretty", options: { colorize: true } },
  }),
});
```

Pino is a structured JSON logger — it produces machine-readable JSON output in production, which log aggregators (Vercel Log Drains, Datadog, etc.) can parse and index. In development, `pino-pretty` formats the same JSON into readable coloured output.

**Why not `console.log`?** Console output is unstructured strings. You cannot search production logs for "all error events on booking ID X". Structured logging with Pino means every log entry is a JSON object with a consistent shape — `level`, `msg`, `time`, and any additional fields the caller provides. Log aggregators can then filter, group, and alert on structured fields.

The level split (debug in development, info in production) reduces noise in production logs. Debug messages about internal state transitions are valuable during development but would flood production with unnecessary data.

---

## 6. Internationalisation (i18n)

### Why URL-based locale routing?

The platform serves Thai domestic travellers and international tourists. URL-based routing (`/th/property/beach-villa` vs `/en/property/beach-villa`) is preferred over cookie-based switching for one critical reason: **SEO**. Google indexes each URL as a separate page and uses `hreflang` metadata to understand the relationship between them. Thai users searching in Thai find the Thai version; English-speaking tourists find the English version. Cookie-based routing would serve all traffic from the same URL, allowing Google to index only one language version.

### `src/shared/lib/i18n/routing.ts`

```typescript
export const routing = defineRouting({
  locales: ["en", "th"],
  defaultLocale: "th",
});

export const { Link, redirect, usePathname, useRouter } = createNavigation(routing);
```

`defineRouting` configures next-intl with the list of supported locales and the default. The exported `Link`, `redirect`, `usePathname`, and `useRouter` are locale-aware replacements for Next.js's built-in navigation primitives. Using these ensures that links are automatically prefixed with the current locale and that redirects land on the correctly-prefixed URL.

**Always import navigation from this file, not from `next/link` or `next/navigation`.** Using the raw Next.js primitives bypasses locale awareness.

### `src/shared/lib/i18n/request.ts`

```typescript
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const messages = (await messageModules[locale]()).default;
  return { locale, messages };
});
```

This file runs on the server for every request and loads the appropriate message bundle. The `hasLocale` guard falls back to Thai if an unsupported locale is requested (e.g., if someone manually types `/fr/` in the URL). Message modules are lazy-imported so that only the relevant language JSON is loaded per request — not both.

### `next.config.ts`

```typescript
const withNextIntl = createNextIntlPlugin("./src/shared/lib/i18n/request.ts");
export default withNextIntl(nextConfig);
```

The path passed to `createNextIntlPlugin` must exactly match the location of the request config file. next-intl uses this at build time to wire its Babel/SWC transforms.

---

## 7. Middleware & Security

### The `proxy.ts` Flow

Every request that is not a static asset, API route, or Next.js internal path passes through `proxy.ts`. The function name `proxy` (not the conventional `middleware`) reflects a Next.js 16 naming convention change.

```
Incoming request
       │
       ▼
┌─────────────────────────┐
│  1. Rate limit check     │ ──→ 429 Too Many Requests (if exceeded)
└─────────────────────────┘
       │
       ▼
┌─────────────────────────┐
│  2. Supabase session     │
│     refresh              │
└─────────────────────────┘
       │
       ▼
┌─────────────────────────┐
│  3. i18n locale routing  │
│     (redirect/rewrite)   │
└─────────────────────────┘
       │
       ▼
┌─────────────────────────┐
│  4. Merge session cookies│
│     into intl response   │
└─────────────────────────┘
       │
       ▼
   Next.js Router
```

**Step 1 — Rate limiting** only applies to paths identified by `getRateLimitKey`. Static assets and most application routes are not rate limited to avoid adding Redis latency to every page load.

**Step 2 — Session refresh** calls `updateSession` which internally calls `supabase.auth.getUser()`. This silently refreshes expiring tokens without the user being logged out.

**Step 3 — i18n routing** handles locale detection and redirection. A bare request to `/` is redirected to `/th/` (the default locale). A request to `/en/properties` passes through.

**Step 4 — Cookie merge** is a subtle but critical step. The Supabase response and the intl response are separate `NextResponse` objects. If the Supabase session refresh set new cookies on the Supabase response but they are not copied to the intl response (which is what the browser actually receives), the refreshed session token is lost and the user is silently logged out on their next request.

The `config.matcher` pattern excludes paths starting with `api`, `_next`, `_vercel`, and any path containing a dot (static files). This ensures the middleware function does not execute for static assets, which would add unnecessary Redis latency to image and CSS requests.

---

### Auth Enforcement: `src/shared/middleware/auth.ts`

```typescript
const PROTECTED_ROUTES: Record<string, Role> = {
  "(host)": "host",
  "(admin)": "admin",
};

export function getRequiredRole(pathname: string): Role | null { ... }
export function isAuthRoute(pathname: string): boolean { ... }
export function isAccountRoute(pathname: string): boolean { ... }
```

This module provides three pure functions that classify pathnames. They are used by the middleware and can also be used inside layout components for redirect logic.

**Why regex-based route matching instead of a route config array?**

Route groups in Next.js App Router (`(host)`, `(admin)`) are directory naming conventions that do not appear in the actual URL. The middleware receives the real URL path, not the file system path. For example, `app/[locale]/(host)/dashboard/page.tsx` maps to the URL `/th/dashboard`. The regex patterns (`/\/(en|th)\/(dashboard|properties|bookings|payouts)/`) match the actual URL segments that correspond to host routes.

**Note:** The current implementation classifies routes by URL pattern. Full authentication enforcement (checking the user's session and roles, then redirecting) is planned for the route group layouts themselves, using the server-side Supabase client. The middleware provides a fast first pass; layout-level checks provide the authoritative gate.

---

### Rate Limiting: `src/shared/middleware/rate-limit.ts`

```typescript
const RATE_LIMITS: Record<string, RateLimitConfig> = {
  auth: { requests: 5, window: "1 m" },
  forgotPassword: { requests: 3, window: "5 m" },
  search: { requests: 30, window: "1 m" },
  booking: { requests: 10, window: "1 m" },
  payment: { requests: 5, window: "1 m" },
  upload: { requests: 20, window: "5 m" },
  webhook: { requests: 100, window: "1 m" },
};
```

Rate limiters are lazily instantiated and cached in a `Map`. The first time a limit key is used, its `Ratelimit` instance is created and stored. Subsequent requests reuse the same instance. This avoids the overhead of constructing a new `Ratelimit` object on every request.

The **sliding window** algorithm (used for all limiters) is more accurate than fixed window counting. With a fixed window, an attacker can burst 5 requests at 11:59:59 and another 5 at 12:00:00, getting 10 requests in 2 seconds. The sliding window algorithm counts requests over a rolling window, preventing this.

**Rate limit key derivation** uses the client's IP address (`x-forwarded-for` header, falling back to `"anonymous"`). Vercel sets `x-forwarded-for` automatically. Using IP rather than user ID means unauthenticated attackers hitting login or registration pages are still rate-limited.

The response includes `X-RateLimit-Remaining` and `X-RateLimit-Reset` headers, which well-behaved clients can use for backoff.

---

## 8. Shared Validators

`src/shared/validators/index.ts` contains Zod schemas that are used across multiple parts of the application. They encode business rules as reusable, composable validation objects.

### `dateRangeSchema`

```typescript
export const dateRangeSchema = z
  .object({
    checkIn: z.string().date(),
    checkOut: z.string().date(),
  })
  .refine((data) => data.checkOut > data.checkIn, {
    message: "Check-out must be after check-in",
    path: ["checkOut"],
  });
```

The `.refine()` cross-field validation is more expressive than what can be done with individual field validators. The `path: ["checkOut"]` tells form libraries (React Hook Form, etc.) which field to attach the error to.

The comparison `data.checkOut > data.checkIn` works correctly for ISO date strings (`"2026-06-01" > "2026-05-31"` is `true`) because ISO 8601 date strings sort lexicographically the same way they sort chronologically.

### `moneySchema`

```typescript
export const moneySchema = z.string().regex(
  /^\d+(\.\d{1,2})?$/,
  "Must be a valid amount with up to 2 decimal places",
).refine((val) => parseFloat(val) > 0, { ... });
```

Money is validated as a string with a regex, not as a JavaScript number. This avoids floating-point precision issues (e.g., `0.1 + 0.2 === 0.30000000000000004`). The regex allows integers and decimal values with up to two decimal places, matching what will be stored in Postgres `NUMERIC(12, 2)` columns.

### `paginationSchema`

```typescript
export const paginationSchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(50).default(20),
});
```

Cursor-based pagination (using a UUID as the cursor) is used instead of offset-based pagination (`page=1, page=2, ...`). Offset pagination has a fundamental problem: if a new record is inserted before the offset window, items shift and the next page will repeat or skip records. Cursor-based pagination always continues from the exact last-seen record. The `limit` cap of 50 prevents a single request from fetching unbounded data.

### `guestCountSchema`

```typescript
export const guestCountSchema = z
  .object({
    guestsCount: z.number().int().min(1).max(100),
    roomsCount: z.number().int().min(1).max(50),
    maxGuestsPerRoom: z.number().int().min(1),
  })
  .refine((data) => data.guestsCount <= data.roomsCount * data.maxGuestsPerRoom, {
    message: "Guest count exceeds room capacity",
    path: ["guestsCount"],
  });
```

The cross-field refine enforces that `guestsCount ≤ roomsCount × maxGuestsPerRoom`. This mirrors the database-level `max_guests` constraint but runs on the client before a round trip is made, giving faster feedback.

---

## 9. App Structure & Routing

### The Two-Layout Pattern

Next.js App Router requires exactly one `<html>` and `<body>` tag per page. In an internationalised app, `<html lang="...">` must change per locale. The solution is a two-level layout:

**`app/layout.tsx`** — The root layout. It cannot render `<html>` and `<body>` because the locale is not known yet. It simply returns `{children}` and sets global metadata.

**`app/[locale]/layout.tsx`** — The locale layout. This is where `<html lang={locale}>` and `<body>` live. It validates the locale from the URL, fetches messages for the `NextIntlClientProvider`, and renders the HTML shell.

```typescript
export default async function LocaleLayout({ children, params }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const messages = await getMessages();
  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
```

`NextIntlClientProvider` makes the translation messages available to all Client Components in the subtree without passing them as props through every level.

### Route Groups

Route groups (`(auth)`, `(guest)`, `(host)`, `(admin)`) are Next.js App Router directories enclosed in parentheses. The parentheses tell Next.js to exclude the segment from the URL — `app/[locale]/(guest)/page.tsx` maps to `/th/`, not `/th/(guest)/`.

Route groups serve two purposes here:

1. **Shared layouts per section** — Each group has its own `layout.tsx` with the appropriate navigation chrome.
2. **Conceptual separation** — Looking at the directory structure immediately tells you which user role sees which pages.

#### `(auth)` Layout

A minimal centred card layout (`min-h-screen flex items-center justify-center`). No navigation header, no footer — auth pages should be distraction-free. Applies to login, register, forgot-password, and the OAuth callback.

#### `(auth)/callback/page.tsx`

```typescript
"use client";

useEffect(() => {
  const supabase = createClient();
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN") router.push("/");
  });
}, [router]);
```

This page is the OAuth redirect target after a successful Google login. Supabase sends the user back to `/callback` with a code in the URL fragment. The browser client exchanges the code for a session token, fires `SIGNED_IN`, and the page redirects to the home page. This must be a Client Component because it uses browser-side auth state events.

#### `(guest)` Layout

The public-facing layout with a header showing the app name and locale switcher, and a footer. The locale switcher uses the `Link` component from `src/shared/lib/i18n/routing` (not from `next/link`) to correctly generate locale-prefixed URLs.

#### `(host)` Layout

A two-column layout: a dark sidebar with navigation (Properties, Bookings, Payouts) and a main content area. Texts come from the `host` translation namespace (`t("dashboard")`, `t("properties")`, etc.). The sidebar navigation items are currently rendered as `<span>` elements — actual `<Link>` components will be added when the target pages are built.

#### `(admin)` Layout

Identical structure to the host layout but with a red sidebar (`bg-red-900`) to visually distinguish the admin interface. The colour difference is intentional and important: an admin must never be confused about which context they are operating in.

---

## 10. Key Patterns & Conventions

### Enum-as-const pattern for shared types

```typescript
// src/shared/types/index.ts
export const BOOKING_STATUSES = [
  "pending_approval",
  "pending_payment",
  "confirmed",
  "checked_in",
  "completed",
  "cancelled",
  "rejected",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
```

Defining enumerations as `as const` arrays rather than TypeScript `enum` declarations gives three advantages:

1. The same array can be passed directly to Drizzle's `{ enum: BOOKING_STATUSES }` and Zod's `z.enum(BOOKING_STATUSES)`, keeping the source of truth in one place.
2. TypeScript `enum` compiles to a runtime object; `as const` arrays compile to nothing extra — they are erased at runtime.
3. The derived type `(typeof BOOKING_STATUSES)[number]` is a union of string literals, which is more compatible with library types than TypeScript's opaque `enum` type.

### No `process.env` access outside of config files

`process.env` is accessed only in `src/config/env.server.ts`, `src/config/env.client.ts`, and the library files that require raw access for Next.js/library reasons. All other files import from `serverEnv` or `clientEnv`. This means:

- If an env var is renamed, there is one place to update.
- TypeScript knows the exact type of every env var after it has passed through the Zod schema.
- Accidentally accessing a server-only env var in a client file would cause a TypeScript error (the `serverEnv` import would fail in a client-only context).

### Drizzle schema files are not circular

Each schema file only imports from files that come before it in the dependency chain:

```
types/index.ts
  └── db/schema/user.ts
        └── db/schema/property.ts
              └── db/schema/room-type.ts
                    ├── db/schema/pricing.ts
                    ├── db/schema/availability.ts
                    └── db/schema/promotion.ts
                          └── db/schema/payment.ts (partial — no FK to bookings)
                                └── db/schema/booking.ts
                                      ├── db/schema/review.ts
                                      └── db/schema/conversation.ts
```

`db/schema/audit.ts` only depends on `user.ts` and has no downward dependencies.

The `payment.ts → booking.ts` circular dependency is broken by omitting the Drizzle FK declaration on `transactions.bookingId` and `payouts.bookingId` and adding the FK constraint via the custom SQL migration instead.

### Supabase Storage path convention

Photos are stored with deterministic paths:

- Property photos: `properties/{propertyId}/photo.webp`
- Room type photos: `room-types/{roomTypeId}/photo.webp`

Both the full URL and the thumbnail URL are stored in the database at upload time. Supabase Storage does not provide on-the-fly image transformation; thumbnails are generated at upload time and their URLs stored alongside the originals.

### CRON_SECRET and webhook security

`CRON_SECRET` is used to authenticate Vercel Cron job requests. Vercel sends this secret as a header; the cron handler validates it before executing. Without this, any public request to the cron endpoint would trigger payout processing.

Payment provider webhooks are validated using their respective HMAC signatures (`OPN_WEBHOOK_SECRET`, `STRIPE_WEBHOOK_SECRET`). Requests with invalid signatures are rejected before any database operations occur.

### Translation key namespaces

Translation keys are namespaced by section:

- `common.*` — app name, shared actions (search, submit, cancel)
- `auth.*` — login, register, password reset
- `host.*` — host dashboard, properties, bookings, payouts
- `admin.*` — admin panel sections

This mirrors the route group structure and prevents key name collisions between sections.

---

_This document was last updated 2026-03-28. As new modules are built, each module should add its own section to this guide explaining its design decisions._
