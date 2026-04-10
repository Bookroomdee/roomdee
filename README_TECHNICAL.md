# RoomDee — Technical Architecture (Human-Readable)

> **Living Document Rule:** Every time a significant architectural decision is made — a new module, a new third-party service, a change in how data flows — **update this file**. The goal is that Poom (the founder) can read this and understand how the whole system fits together without reading every line of code.

---

## What RoomDee Is (One Paragraph)

RoomDee is a property booking marketplace for Thailand — think Airbnb but Thai-first. Guests search and book rooms. Hosts list their properties and manage availability. Admins approve listings. The app is bilingual (Thai/English) and supports both Thai payments (PromptPay) and international cards (Stripe). It's built on Next.js and Supabase.

---

## How a Request Flows Through the System

Every request that hits RoomDee goes through these layers in order:

```
Browser
  │
  ▼
proxy.ts  ──── (1) Rate limiting via Upstash Redis
  │        ──── (2) Supabase session refresh (keeps user logged in)
  │        ──── (3) Role enforcement: guest / host / admin
  │
  ▼
Next.js Page (Server Component)
  │        ──── reads data directly from Supabase / Drizzle
  ▼
Client Component (if interactive)
  │        ──── calls Server Actions for mutations
  ▼
Server Action
  │        ──── (1) Authenticate: getUser()
  │        ──── (2) Validate: Zod schema
  │        ──── (3) Authorize: scope query to user
  │        ──── (4) Business logic
  ▼
Supabase (Postgres + Auth + Storage)
```

The most important rule: **every mutation goes through a Server Action** — the browser never writes directly to the database.

---

## Authentication System

**Provider:** Supabase Auth (handles passwords, tokens, OAuth)

### How login works (Email + Password)

1. User fills form → `LoginForm` component
2. Form calls `login-user` server action
3. Server action validates with Zod, calls `supabase.auth.signInWithPassword()`
4. Supabase sets a cookie → user is now logged in
5. Server action redirects to `?next=` param or homepage

### How Google OAuth works

1. User clicks "Sign in with Google" → `OAuthButtons` component
2. Supabase generates a redirect URL → browser goes to Google
3. Google authenticates the user → redirects back to `/[locale]/auth/callback?code=...`
4. The callback page calls `provision-oauth-user` server action
5. Server action uses **admin client** to sync Google profile into our `users` table and set `app_metadata.role = "guest"` (first-time only)
6. User is redirected to homepage

### Role System

Roles are stored in `app_metadata.role` inside Supabase Auth (NOT in a cookie or localStorage). This is a server-side field that the browser cannot forge. The three roles are:

| Role    | Can do                                                     |
| ------- | ---------------------------------------------------------- |
| `guest` | Search, book, view listings                                |
| `host`  | Everything guest can do + list properties, manage bookings |
| `admin` | Everything + approve listings, manage users                |

When a new user registers (email or Google), they get `role = "guest"` automatically.

### Why we use `getUser()` not `getSession()`

`getSession()` reads from the browser cookie and returns whatever is there — it can be stale or forged. `getUser()` re-validates the token with Supabase's servers every time. We always use `getUser()` for any security decision.

---

## Database

**Technology:** Supabase (Postgres) + Drizzle ORM

We never write raw SQL except for PostGIS (map queries) and window functions. Everything else uses Drizzle's query builder.

### Tables by domain

| Domain       | Tables                                                                                                              | Purpose                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Users/Auth   | `users`, `user_roles`, `host_profiles`                                                                              | Who people are and their roles                           |
| Properties   | `properties`, `property_translations`, `property_photos`, `amenities`, `amenity_translations`, `property_amenities` | Listings                                                 |
| Room Types   | `room_types`, `room_type_translations`, `room_type_photos`                                                          | Hotel rooms / condo units                                |
| Pricing      | `room_type_pricing`, `seasonal_pricing`, `pricing_suggestions`                                                      | How much things cost                                     |
| Availability | `availability`                                                                                                      | Which rooms are free on which dates                      |
| Bookings     | `bookings`, `payment_schedule`                                                                                      | Reservations                                             |
| Payments     | `transactions`, `payouts`                                                                                           | Money in and out                                         |
| Promotions   | `promotions`                                                                                                        | Discount codes                                           |
| Reviews      | `reviews`                                                                                                           | Guest reviews                                            |
| Messaging    | `conversations`, `messages`                                                                                         | Host/guest chat                                          |
| Audit        | `audit_log`                                                                                                         | Immutable record of financial events (legal requirement) |

### Key design decisions

- **Availability is decremented at booking creation** (not after payment). PromptPay transfers can take hours — we don't want two guests booking the same room.
- **Money is stored as `numeric` (string in code)**. Always `parseFloat()` before math — never trust it as a number.
- **`audit_log` is insert-only** — nothing is ever updated or deleted there. Required for financial compliance.

---

## Project Structure

```
app/[locale]/           ← URL routing (Next.js App Router)
  (auth)/               ← login, register, callback, forgot/reset password
  (guest)/              ← homepage, search, property pages, booking
  (host)/               ← host dashboard (role-protected: host only)
  (admin)/              ← admin panel (role-protected: admin only)
  settings/             ← account settings (any logged-in user)

src/
  config/               ← environment variables (Zod-validated, fail fast on startup)
  shared/               ← code used by 3+ modules (DB, Supabase clients, logger, Redis)
  modules/[domain]/     ← all business logic lives here, one folder per feature
    actions/            ← server actions (mutations — write operations)
    queries/            ← database reads
    components/         ← React components for this domain
    __tests__/          ← unit tests (Vitest)
    types.ts            ← TypeScript types for this domain
    index.ts            ← public API — other modules can only import from here

proxy.ts                ← Next.js middleware (runs on every request)
messages/               ← i18n strings (en.json, th.json)
```

**The golden rule for modules:** If module A needs something from module B, it imports from `src/modules/B/index.ts` — never from inside B's folders. This keeps the codebase from becoming a tangled mess.

---

## Security Model (5 Layers)

Security is defense-in-depth — we check at every layer, not just one:

| Layer                 | Where                                            | What it does                                              |
| --------------------- | ------------------------------------------------ | --------------------------------------------------------- |
| 1. Rate Limiting      | `proxy.ts` + Upstash Redis                       | Blocks brute force, DDoS                                  |
| 2. Bot Protection     | Cloudflare Turnstile                             | Blocks bots on login/register/checkout forms              |
| 3. Input Validation   | Zod schemas in server actions                    | Rejects malformed data before it touches the DB           |
| 4. Auth Check         | `supabase.auth.getUser()` in every server action | Confirms the user is who they say they are                |
| 5. Row Level Security | Supabase Postgres RLS policies                   | DB rejects unauthorized access even if app code has a bug |

**Known gaps before launch** (tracked in `docs/security-guidelines.md`):

- Security headers not yet set in `next.config.ts` (CSP, HSTS, etc.)
- RLS policies not yet written for most tables
- Turnstile tokens not yet verified server-side in all forms

---

## Third-Party Services

| Service                 | What we use it for                                   | Cost model                |
| ----------------------- | ---------------------------------------------------- | ------------------------- |
| Supabase                | Database (Postgres), Auth (JWT/OAuth), File Storage  | Free tier → pay per usage |
| Upstash Redis           | Rate limiting (per-IP and per-user)                  | Pay per request           |
| Vercel                  | Hosting + CDN + Edge Functions                       | Free tier → pay per usage |
| Cloudflare Turnstile    | Bot protection on forms                              | Free                      |
| Resend + React Email    | Transactional emails (welcome, booking confirmation) | Pay per email             |
| Stripe                  | International card payments                          | % per transaction         |
| Opn Payments            | Thai payments (PromptPay, TrueMoney, Thai cards)     | % per transaction         |
| Leaflet + OpenStreetMap | Maps (no Google Maps fees)                           | Free                      |

---

## i18n (Bilingual Thai/English)

URLs carry the locale: `/th/login` vs `/en/login`. The locale is set by `next-intl` middleware. All user-visible text lives in `messages/en.json` and `messages/th.json` — no hardcoded strings in components.

---

## Testing Strategy

- **Framework:** Vitest (fast, works with TypeScript and Next.js aliases natively)
- **What we test:** Server actions and queries (business logic + edge cases)
- **What we don't test:** UI components (too slow to maintain, better covered by E2E)
- **Pattern:** TDD — write a failing test first, then implement, then verify it passes
- **Command:** `pnpm test` runs all tests; `pnpm test:watch` watches for changes

---

## How to Update This Document

When any of these happen, update the relevant section:

| Change                                   | Update section                               |
| ---------------------------------------- | -------------------------------------------- |
| New feature module added (e.g., reviews) | Project Structure + Database                 |
| New third-party service integrated       | Third-Party Services                         |
| Auth flow changed                        | Authentication System                        |
| New role added                           | Authentication System → Role System          |
| Security layer added or removed          | Security Model                               |
| Major architectural shift                | Everything relevant + add a dated note below |

### Architecture Change Log

| Date       | Change                                         | Why                                                                              |
| ---------- | ---------------------------------------------- | -------------------------------------------------------------------------------- |
| 2026-04-09 | Added Google OAuth callback + session handling | Allow users to sign in with Google; provisions user record + role on first login |
| 2026-04-09 | Added Vitest test infrastructure               | Automated tests for server actions and queries                                   |
