# Auth Middleware Refinement — Design Spec

**GitHub Issue:** #9 — [SP2] Auth middleware: route protection + session refresh
**Date:** 2026-03-30
**Branch:** feat/sub-project-2

## Overview

Refine the existing proxy middleware (`proxy.ts`) and auth infrastructure from SP1. The core middleware is already working — this issue fills four specific gaps identified during review.

## Scope

| #   | Change                                             | File(s)                         | Type      |
| --- | -------------------------------------------------- | ------------------------------- | --------- |
| 1   | `?next=` param on login redirect                   | `proxy.ts`, `callback/page.tsx` | Code      |
| 2   | Redirect authenticated users away from auth routes | `proxy.ts`                      | Code      |
| 3   | Host layout redirect to `/become-host`             | `(host)/layout.tsx`             | Code      |
| 4   | Expired session handling                           | None                            | Test only |

### Out of scope

- Login/register form implementation (issue #2/#3, assigned to teammates)
- `isAccountRoute()` changes (already covers `/account/*` sub-paths via regex without `$` anchor)
- Accept-Language fallback (handled by `next-intl` out of the box, verify only)
- `/become-host` page (future ticket, public route)
- Middleware-level role checking (stays in layout for DB accuracy)

## Design

### 1. `?next=` parameter — login redirect preservation

**Problem:** When unauthenticated users hit a protected route, they're redirected to `/login` but lose their original destination.

**Solution:** Append `?next=/original-path` to the login redirect URL in `proxy.ts`.

**In `proxy.ts`:**

```typescript
if (requiredRole && !user) {
  const locale = pathname.split("/")[1] ?? routing.defaultLocale;
  const loginUrl = new URL(`/${locale}/login`, request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}
```

**In `app/[locale]/(auth)/callback/page.tsx`:**

Read the `?next=` param after sign-in and redirect there instead of always going to `/`.

Validation rules (applied on the consuming side):

- Must start with `/`
- Must not contain `//` (prevents protocol-relative URLs like `//evil.com`)
- Falls back to `/` if missing or invalid

```typescript
function isValidNext(path: string | null): path is string {
  if (!path) return false;
  return path.startsWith("/") && !path.includes("//");
}
```

On `SIGNED_IN` event:

```typescript
router.push(isValidNext(nextPath) ? nextPath : "/");
```

**Note for teammates (issues #2/#3):** The login page must forward the `?next=` query param to the OAuth/callback URL so it's available after authentication completes. Example: if user lands on `/en/login?next=/en/dashboard`, the Supabase auth redirect URL should include `?next=/en/dashboard` in the callback.

### 2. Redirect authenticated users away from auth routes

**Problem:** Logged-in users can still visit `/login` and `/register`. They should be redirected home.

**Solution:** Add a check in `proxy.ts` after auth enforcement:

```typescript
if (isAuthRoute(pathname) && user) {
  const locale = pathname.split("/")[1] ?? routing.defaultLocale;
  return NextResponse.redirect(new URL(`/${locale}`, request.url));
}
```

This uses the existing `isAuthRoute()` helper which matches `/login`, `/register`, `/forgot-password`, and `/callback`.

### 3. Host layout redirect to `/become-host`

**Problem:** Authenticated users without the host role who visit `(host)` routes (e.g., `/dashboard`) are redirected to `/` (home). The issue specifies they should go to `/become-host` instead.

**Solution:** One-line change in `app/[locale]/(host)/layout.tsx`:

```typescript
// Before
if (roleRecord.length === 0) {
  redirect(`/${locale}`);
}

// After
if (roleRecord.length === 0) {
  redirect(`/${locale}/become-host`);
}
```

The `/become-host` page will be a public landing page built in a future ticket. It was decided to keep it public (no auth required) to reduce friction for host sign-ups. Until the page is built, this redirect will hit the 404 page, which is acceptable during development.

### 4. Expired session handling (verification only)

**Problem:** Need to confirm that a fully expired session on a protected route results in a clean redirect to login, not an error page.

**Analysis:** The existing `updateSession()` calls `supabase.auth.getUser()`, which returns `{ data: { user: null } }` when the session is expired. The error is destructured away. In `proxy.ts`, `user` being `null` triggers the login redirect for protected routes.

**No code change needed.** This is a manual test:

1. Log in and visit a protected route (confirm it works)
2. Delete or corrupt the Supabase auth cookies in browser devtools
3. Visit a protected route
4. Expected: redirect to `/login?next=/original-path`
5. Not expected: error page or unhandled exception

## Execution order

1. `proxy.ts` changes (items 1 + 2) — both are in the same file
2. `callback/page.tsx` changes (item 1 consumer side)
3. `(host)/layout.tsx` change (item 3)
4. Manual verification of expired session behavior (item 4)

## Acceptance criteria

From the GitHub issue, filtered to this scope:

- [ ] Login redirect includes `?next=/original-path` query param
- [ ] `?next=` param is validated (relative path, no `//`)
- [ ] Callback page redirects to `?next=` destination after sign-in
- [ ] Authenticated users on auth routes are redirected to home
- [ ] Host routes: authenticated non-hosts redirected to `/become-host`
- [ ] Expired session on protected route → redirect to login (not error page)
- [ ] Passes `next build` with no type errors
