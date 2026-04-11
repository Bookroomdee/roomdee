# Pre-Launch Backlog

Items that **must be resolved before production launch**. Each entry has a severity, source, and the file/line to fix.

> **How to use:** When an item is fixed, mark it `[x]` and add the commit hash.

---

## Security

- [ ] **SEC-01** `OAuthButton` — `next` prop not validated at source before embedding in `redirectTo` — if a future caller passes an unvalidated `?next=` from the URL, the server-side `isValidNext` is the only guard (defense-in-depth violated)
  - File: `src/modules/auth/components/OAuthButton.tsx:21`
  - Fix: validate `next` with `isValidNext` before passing to `encodeURIComponent`; move `isValidNext` to a shared util

- [ ] **SEC-02** `isValidNext` — after constructing destination with `new URL(...)`, add `destination.origin !== APP_URL` guard as a second line of defense against open redirect
  - File: `app/[locale]/(auth)/callback/route.ts:75-77`
  - Fix: assert `new URL(destination).origin === serverEnv.APP_URL` before redirecting

- [ ] **SEC-03** `deleteAccount` — logs `user.email` after deletion, violating PDPA/GDPR right to erasure (email persists in log storage for retention period after account is wiped)
  - File: `src/modules/settings/actions/deleteAccount.ts:56`
  - Fix: remove `email` from `logger.info` — `userId` alone is sufficient for audit correlation

- [ ] **SEC-04** No rate limit on `/[locale]/callback` route — attacker can spam crafted `?code=` values causing repeated Supabase API calls
  - File: `src/shared/middleware/rate-limit.ts`
  - Fix: add `/callback` to `getRateLimitKey()` with a generous limit (e.g. 20 req/min per IP)

---

## Correctness / Data Integrity

- [ ] **DAT-01** `provisionOAuthUser` — no `.onConflictDoNothing()` on `users`/`userRoles` insert — concurrent double-login (e.g. double-click) can cause one transaction to fail after the other commits, potentially leaving `userRoles` row missing for that user
  - File: `src/modules/auth/actions/provision-oauth-user.ts:67-79`
  - Fix: add `.onConflictDoNothing()` to both `tx.insert(users)` and `tx.insert(userRoles)` to make provisioning idempotent

- [ ] **DAT-02** `deleteAccount` — cookie clearing loop not wrapped in `try/catch` — if it throws after `admin.deleteUser()` succeeds, client receives an error and may show "retry" on an already-deleted account
  - File: `src/modules/settings/actions/deleteAccount.ts:49-54`
  - Fix: wrap `cookieStore.getAll().forEach(...)` in `try/catch`; always return `{ success: true }` once `deleteUser` has succeeded

---

## Reliability

- [ ] **REL-01** `logout` — `signOut()` return value not checked — if Supabase API is temporarily down, the error is swallowed and the user is redirected to `/login` but session cookies may still be valid
  - File: `src/modules/auth/actions/logout.ts:11`
  - Fix: destructure `{ error }` from `signOut()` and log a warning if present before redirecting

- [ ] **REL-02** `supabase/server.ts` `setAll` — blanket `try/catch` swallows cookie write errors — in a Route Handler context cookies are writable, so a silent failure here means session cookies are not set and `getUser()` returns null on the next call
  - File: `src/shared/lib/supabase/server.ts:29-33`
  - Fix: remove the `try/catch` or re-throw in Route Handler context; the catch was intended only for Server Components where `setAll` is legitimately read-only

---

## Infrastructure / Config (pre-deploy checklist)

- [ ] **INF-01** RLS policies not yet written for most tables — DB currently trusts app-layer auth entirely
  - File: `src/shared/db/schema/`
  - Ref: `docs/security-guidelines.md`

- [ ] **INF-02** Cloudflare Turnstile tokens not yet verified server-side on all auth routes
  - Ref: `docs/security-guidelines.md`

- [ ] **INF-03** `proxy.ts` — role enforcement (`getRequiredRole`) not wired — host/admin routes not enforced at middleware layer
  - File: `proxy.ts`
  - Ref: `docs/security-guidelines.md`

- [ ] **INF-04** Rate limiting — booking and payment routes not in `getRateLimitKey()`
  - File: `src/shared/middleware/rate-limit.ts`

- [ ] **INF-05** IP extraction uses spoofable `x-forwarded-for` — should use `x-vercel-forwarded-for`
  - File: `src/shared/middleware/rate-limit.ts`

---

## Auth Hardening

- [ ] **AUT-01** `proxy.ts` — `user.app_metadata?.role` cast directly to `Role` without Zod validation — if Supabase returns an unexpected value, TypeScript's type assertion hides it and `userRole !== requiredRole` silently allows or blocks access
  - File: `proxy.ts:58`
  - Fix: validate with `z.enum(["guest", "host", "admin"]).safeParse(user.app_metadata?.role)` before casting; treat a parse failure as "no role"

- [ ] **AUT-02** `next.config.ts` CSP missing `Permissions-Policy` header and `form-action` directive — `form-action` limits where forms can POST (prevents form hijacking); `Permissions-Policy` restricts browser APIs (camera, geolocation, microphone)
  - File: `next.config.ts`
  - Fix: add `Permissions-Policy: camera=(), microphone=(), geolocation=()` header; add `form-action 'self'` to CSP string
