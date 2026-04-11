# Auth Middleware Refinement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill four gaps in the existing auth middleware — `?next=` redirect preservation, auth route guarding for logged-in users, host redirect to `/become-host`, and expired session verification.

**Architecture:** Minimal patches to three existing files (`proxy.ts`, `callback/page.tsx`, `(host)/layout.tsx`). No new files or abstractions. The `?next=` validation is a pure function inlined where it's consumed.

**Tech Stack:** Next.js 16, Supabase Auth, next-intl

**Spec:** `docs/superpowers/specs/2026-03-30-auth-middleware-refinement-design.md`

---

### Task 1: Add `?next=` param and auth route redirect to proxy.ts

**Files:**

- Modify: `proxy.ts:36-41`

- [ ] **Step 1: Add `?next=` param to login redirect and auth route guard**

Replace the auth enforcement block (lines 36-41) and add the auth route redirect after it:

```typescript
// 3. Auth enforcement — redirect unauthenticated users away from protected routes
const requiredRole = getRequiredRole(pathname);
if (requiredRole && !user) {
  const locale = pathname.split("/")[1] ?? routing.defaultLocale;
  const loginUrl = new URL(`/${locale}/login`, request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

// 4. Redirect authenticated users away from auth routes (login, register, etc.)
if (isAuthRoute(pathname) && user) {
  const locale = pathname.split("/")[1] ?? routing.defaultLocale;
  return NextResponse.redirect(new URL(`/${locale}`, request.url));
}
```

This requires importing `isAuthRoute` — update the existing import on line 5:

```typescript
import { getRequiredRole, isAuthRoute } from "@/shared/middleware/auth";
```

Also update the comment on line 44 (the i18n section) from `// 4.` to `// 5.` since we added a new step 4.

- [ ] **Step 2: Verify the build passes**

Run: `pnpm build`
Expected: No type errors. Build completes successfully.

- [ ] **Step 3: Commit**

```bash
git add proxy.ts
git commit -m "feat: add ?next= param to login redirect and guard auth routes for logged-in users"
```

---

### Task 2: Consume `?next=` param in callback page

**Files:**

- Modify: `app/[locale]/(auth)/callback/page.tsx`

- [ ] **Step 1: Update callback page to read and validate `?next=` param**

Replace the entire file content with:

```typescript
"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/shared/lib/i18n/routing";
import { createClient } from "@/shared/lib/supabase/client";

function isValidNext(path: string | null): path is string {
  if (!path) return false;
  return path.startsWith("/") && !path.includes("//");
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  useEffect(() => {
    const supabase = createClient();
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        router.push(isValidNext(nextPath) ? nextPath : "/");
      }
    });
    return () => subscription.subscription.unsubscribe();
  }, [router, nextPath]);

  return <p>Completing login...</p>;
}
```

**Changes from the original:**

- Added `useSearchParams` import (replaces unused `useParams`)
- Added `isValidNext()` validation function — checks the path starts with `/` and has no `//` (prevents open redirects like `//evil.com`)
- Reads `?next=` from URL search params
- Redirects to `nextPath` if valid, otherwise `/`
- Removed unused `locale` variable and `useParams` import
- Updated `useEffect` dependency array: `[router, nextPath]` instead of `[router, locale]`

- [ ] **Step 2: Verify the build passes**

Run: `pnpm build`
Expected: No type errors. Build completes successfully.

- [ ] **Step 3: Commit**

```bash
git add app/[locale]/(auth)/callback/page.tsx
git commit -m "feat: consume ?next= param in auth callback for post-login redirect"
```

---

### Task 3: Change host layout redirect to `/become-host`

**Files:**

- Modify: `app/[locale]/(host)/layout.tsx:31`

- [ ] **Step 1: Update the redirect destination**

Change line 31 from:

```typescript
redirect(`/${locale}`);
```

to:

```typescript
redirect(`/${locale}/become-host`);
```

No other changes needed in this file.

- [ ] **Step 2: Verify the build passes**

Run: `pnpm build`
Expected: No type errors. Build completes successfully.

- [ ] **Step 3: Commit**

```bash
git add app/[locale]/(host)/layout.tsx
git commit -m "feat: redirect non-host users to /become-host instead of home"
```

---

### Task 4: Verify expired session behavior (manual test)

**Files:** None — test only.

- [ ] **Step 1: Start the dev server**

Run: `pnpm dev`

- [ ] **Step 2: Test expired session redirect**

1. Open the app in a browser and log in (if auth forms are available; otherwise skip to step 3)
2. Open browser devtools → Application → Cookies
3. Delete all cookies starting with `sb-` (Supabase auth cookies)
4. Navigate to a protected route: `http://localhost:3000/th/dashboard`
5. **Expected:** Redirect to `/th/login?next=/th/dashboard`
6. **Not expected:** Error page, blank page, or unhandled exception

If login forms are not yet implemented (issue #2/#3), verify that:

- Visiting `/th/dashboard` without any auth cookies redirects to `/th/login?next=/th/dashboard`
- The URL contains the `?next=` parameter with the original path

- [ ] **Step 3: Document the result**

If the test passes, no action needed. If it fails, create a follow-up issue describing the failure.
