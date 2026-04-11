# Security Fixes Implementation Plan

> **Branch:** `feat/security-fixes`  
> **Base:** `feat/sub-project-2`  
> **Status:** In Progress  
> **Last Updated:** 2026-04-05

---

## Overview

Archer-SN identified 8 security findings in PR #18 (login page). 2 were fixed in that PR; 6 remain for this branch.

| FIND # | Severity | Title                                                 | PR #18   | This Branch    | Status  |
| ------ | -------- | ----------------------------------------------------- | -------- | -------------- | ------- |
| 001    | CRITICAL | Authorization bypass: role not enforced in middleware | ❌       | ✅ In Progress | WORKING |
| 002    | HIGH     | Missing fetch timeout (Turnstile)                     | ✅ Fixed | —              | DONE    |
| 003    | MEDIUM   | Missing HSTS header                                   | ❌       | ✅ TODO        | —       |
| 004    | MEDIUM   | CSP `unsafe-eval`/`unsafe-inline` in production       | ❌       | ✅ TODO        | —       |
| 005    | MEDIUM   | `EXPECTED_HOSTNAME` optional — hostname bypass        | ❌       | ✅ TODO        | —       |
| 006    | MEDIUM   | Rate limiting not wired for booking/payment           | ❌       | ✅ TODO        | —       |
| 007    | LOW      | Inconsistent IP extraction                            | ✅ Fixed | —              | DONE    |
| 008    | LOW      | PII (email) logged on duplicate registration          | ❌       | ✅ TODO        | —       |

---

## Completed in PR #18 (`feat/login`)

### ✅ FIND-002: Missing Fetch Timeout

**File:** `src/modules/auth/actions/login-user.ts:24`

**What:** Added 5-second timeout to Turnstile verification fetch to prevent indefinite API hangs.

```ts
const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
  method: "POST",
  headers: { "Content-type": "application/json" },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(5000), // ← Added
});
```

**Why:** If Cloudflare's API hangs, the server action blocks indefinitely → resource exhaustion DoS.

---

### ✅ FIND-007: Inconsistent IP Extraction

**File:** `src/modules/auth/actions/login-user.ts:70-73`

**What:** Standardized IP extraction with fallback to `x-forwarded-for` for non-Vercel environments.

```ts
const ip =
  headersList.get("x-vercel-forwarded-for") ??
  headersList.get("x-forwarded-for")?.split(",")[0].trim() ??
  null;
```

**Why:** In non-Vercel environments (local dev), always getting `null` weakens Turnstile's IP binding.

---

## In Progress — `feat/security-fixes`

### 🟠 FIND-001: Authorization Bypass in Middleware (CRITICAL)

**Files:**

- `proxy.ts`
- `src/modules/auth/actions/register-user.ts` (pending)

**Problem:** `proxy.ts` checks if user exists but **never verifies the user's role**. A guest user logged in can access `/dashboard` (host only) or `/admin/*` (admin only) because middleware only enforces authentication, not authorization.

**Current code (buggy):**

```ts
const requiredRole = getRequiredRole(pathname);
if (requiredRole && !user) {  // ← Only checks if user exists, not role
  redirect to login
}
```

**Fixed code:**

```ts
const requiredRole = getRequiredRole(pathname);

if (requiredRole) {
  if (!user) {
    // Not logged in
    redirect to login with ?next=
  }

  // User is logged in — check their role
  const userRole = user.user_metadata?.role as Role | undefined;
  if (userRole !== requiredRole) {
    // Wrong role — don't return 403 (reveals route exists)
    redirect to home
  }
}
```

**Why user_metadata?** Role is stored in `user_roles` table, but querying DB on every request is slow. Instead, store role in Supabase Auth's `user_metadata` — middleware can check instantly without DB query.

**Status:**

- [x] Add role check to `proxy.ts` (lines 39-63)
- [ ] Import `Role` type
- [ ] Update `register-user.ts` to set `user_metadata.role` during registration

**Commits needed:**

1. `fix(security): wire role enforcement in proxy middleware` (FIND-001a)
2. `fix(security): store user role in metadata during registration` (FIND-001b)

---

## TODO — `feat/security-fixes`

### ⬜ FIND-003: Missing HSTS Header

**File:** `next.config.ts`

**Problem:** No HTTP security headers are set. HSTS is missing.

**Fix:** Add to security headers array:

```ts
{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }
```

**Ref:** `docs/security-guidelines.md` lines 40-74

---

### ⬜ FIND-004: CSP `unsafe-eval`/`unsafe-inline` in Production

**File:** `next.config.ts`

**Problem:** CSP includes `'unsafe-eval' 'unsafe-inline'` in all environments including production.

**Fix:** Use `process.env.NODE_ENV` to conditionally tighten CSP:

```ts
const isProduction = process.env.NODE_ENV === "production";

const cspValue = isProduction
  ? "script-src 'self' https://challenges.cloudflare.com" // Tight in prod
  : "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com"; // Loose in dev
```

---

### ⬜ FIND-005: EXPECTED_HOSTNAME Optional

**File:** `src/config/env.server.ts`

**Problem:** `EXPECTED_HOSTNAME` is optional; when not set, hostname validation is skipped. A phishing site with the same Turnstile site key can obtain valid tokens and replay them.

**Fix:** Make required in production:

```ts
EXPECTED_HOSTNAME: z.string().min(1); // Was .optional()
```

OR add a note in `.env.example` marking it as required before production launch.

---

### ⬜ FIND-006: Rate Limiting Not Wired for Booking/Payment

**File:** `src/shared/middleware/rate-limit.ts:46-52`

**Problem:** `RATE_LIMITS` config has `booking` and `payment` but `getRateLimitKey()` never returns these keys.

**Fix:** Add cases to `getRateLimitKey()`:

```ts
if (pathname.includes("/checkout") || pathname.includes("/booking")) return "booking";
if (pathname.includes("/api/payment")) return "payment";
```

---

### ⬜ FIND-008: PII Logged on Duplicate Registration

**File:** `src/modules/auth/actions/register-user.ts:95`

**Problem:** Email is logged in plaintext:

```ts
logger.info({ email: input.email }, ...)  // ← PII in logs
```

**Fix:** Hash or truncate before logging:

```ts
const emailHash = input.email.split("@")[0].substring(0, 3) + "***";
logger.info({ emailHash }, "Email already registered");
```

OR use a hash function to irreversibly hash the email.

---

## Implementation Order

1. **FIND-001 (CRITICAL)** — Complete immediately
   - [ ] Commit 1a: proxy.ts role check
   - [ ] Commit 1b: register-user.ts role metadata

2. **FIND-003, 004, 005** (MEDIUM) — Security headers
   - [ ] Commit: next.config.ts security headers + conditional CSP + EXPECTED_HOSTNAME
   - OR split into separate commits if large

3. **FIND-006** (MEDIUM) — Rate limiting
   - [ ] Commit: rate-limit.ts booking/payment routes

4. **FIND-008** (LOW) — PII in logs
   - [ ] Commit: register-user.ts email truncation/hash

---

## Testing Checklist

After each commit:

- [ ] `pnpm build 2>&1 | head -20` — no TypeScript errors
- [ ] TypeScript strict mode passes
- [ ] No linting errors

Final PR:

- [ ] All 6 findings in this branch are addressed
- [ ] Code review passes
- [ ] Merge into `feat/sub-project-2`

---

## References

- **Security guidelines:** `docs/security-guidelines.md` (lines 76-128)
- **Code review findings:** Archer-SN's review on PR #18
- **Database schema:** `src/shared/db/schema/user.ts` (user_roles table)
- **Auth types:** `src/shared/types/index.ts` (Role union type)

---

## Notes for Future Reference

- **Why `user_metadata` instead of DB query?** Middleware runs on every request. Querying the database would add ~50ms latency per request. Storing role in `user_metadata` keeps middleware fast.
- **Why not return 403 on wrong role?** Security best practice — don't reveal that a route exists to unauthorized users. Redirect to home instead.
- **Why check `!user` before checking role?** The order matters:
  1. Not authenticated → send to login with post-login redirect
  2. Authenticated but wrong role → send to home (different message implicitly)
