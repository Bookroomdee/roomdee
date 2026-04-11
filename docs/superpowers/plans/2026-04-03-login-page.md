# Login Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the login page at `/[locale]/(auth)/login` with email/password login (server action) and Google OAuth (client-side redirect), including Turnstile bot protection and `?next=` redirect support.

**Architecture:** A `LoginForm` client component owns state via `useActionState(loginUser, null)`. The `loginUser` server action validates input, verifies Turnstile, calls `signInWithPassword`, then calls `redirect()` on success — it never returns `success: true` to the client. Google OAuth is handled client-side by `OAuthButtons` → `OAuthButton`, which calls `supabase.auth.signInWithOAuth()` and redirects the browser to Supabase. The `?next=` parameter is read by `LoginForm` via `useSearchParams()`, passed as a hidden field to the server action (validated by `isSafeNext()` before redirect), and forwarded to `OAuthButton` for encoding in the OAuth `redirectTo` URL.

**Tech Stack:** Next.js 16 App Router, React 19 `useActionState`, Supabase Auth (password + OAuth), Zod, Cloudflare Turnstile (`@marsidev/react-turnstile`), next-intl

---

## File Map

| File                                           | Action | Responsibility                                           |
| ---------------------------------------------- | ------ | -------------------------------------------------------- |
| `src/modules/auth/types.ts`                    | Modify | Add `LoginResult` union type                             |
| `messages/en.json`                             | Modify | Add login-specific i18n keys                             |
| `messages/th.json`                             | Modify | Add login-specific i18n keys                             |
| `src/modules/auth/validators/login.ts`         | Create | Zod schema: email + password                             |
| `src/modules/auth/actions/login-user.ts`       | Create | Server action: Turnstile → signInWithPassword → redirect |
| `src/modules/auth/components/OAuthButton.tsx`  | Create | Single OAuth provider button (client-side OAuth flow)    |
| `src/modules/auth/components/OAuthButtons.tsx` | Create | Config-driven list of OAuth buttons                      |
| `src/modules/auth/components/LoginForm.tsx`    | Create | Form UI + `useActionState` + `useSearchParams`           |
| `src/modules/auth/index.ts`                    | Modify | Export `LoginForm`                                       |
| `app/[locale]/(auth)/login/page.tsx`           | Modify | Replace placeholder with `LoginForm`                     |
| `app/[locale]/(auth)/callback/page.tsx`        | Modify | Harden `isValidNext()` against open redirect bypasses    |

---

## Task 1: Add LoginResult type

**Files:**

- Modify: `src/modules/auth/types.ts`

**Why:** `useActionState` in `LoginForm` needs a type for the action's return value. `LoginResult` has no `success: true` variant — the action calls `redirect()` on success and never returns to the client.

- [ ] **Step 1: Add the type**

Open `src/modules/auth/types.ts` and append:

```ts
// Returned by loginUser server action — no success:true variant because action redirects on success
export type LoginResult = {
  success: false;
  error: "invalidCredentials" | "invalidTurnstile" | "serverError";
};
```

The file should now look like:

```ts
export type RegisterResult =
  | { success: true; email: string }
  | { success: false; error: "invalidTurnstile" | "serverError" | "validationError" };

export type LoginResult = {
  success: false;
  error: "invalidCredentials" | "invalidTurnstile" | "serverError";
};
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -30
```

Expected: no errors related to `types.ts`

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/types.ts
git commit -m "feat: add LoginResult type to auth module"
```

---

## Task 2: Add login i18n keys

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

**Why:** All user-visible strings go through next-intl. Keys `email`, `password`, `forgotPassword`, `googleLogin`, `noAccount`, `loginTitle`, `errors.invalidTurnstile`, `errors.serverError` already exist — only add the four new ones.

- [ ] **Step 1: Add keys to en.json**

In `messages/en.json`, inside the `"auth"` object, add the following four keys (alongside the existing ones):

```json
"loginButton": "Log in",
"loggingIn": "Logging in...",
"orContinueWith": "Or continue with",
"errors": {
  ...existing keys...,
  "invalidCredentials": "Incorrect email or password"
}
```

The full `auth.errors` object in `en.json` after the change:

```json
"errors": {
  "invalidTurnstile": "Security check failed. Please try again.",
  "serverError": "Something went wrong. Please try again.",
  "validationError": "Please check your input and try again.",
  "invalidCredentials": "Incorrect email or password"
}
```

And add these at the top level of `"auth"`:

```json
"loginButton": "Log in",
"loggingIn": "Logging in...",
"orContinueWith": "Or continue with"
```

- [ ] **Step 2: Add keys to th.json**

In `messages/th.json`, inside the `"auth"` object, make the same additions:

```json
"loginButton": "เข้าสู่ระบบ",
"loggingIn": "กำลังเข้าสู่ระบบ...",
"orContinueWith": "หรือเข้าสู่ระบบด้วย"
```

The full `auth.errors` object in `th.json` after the change:

```json
"errors": {
  "invalidTurnstile": "การตรวจสอบความปลอดภัยล้มเหลว กรุณาลองใหม่",
  "serverError": "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง",
  "validationError": "กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง",
  "invalidCredentials": "อีเมลหรือรหัสผ่านไม่ถูกต้อง"
}
```

- [ ] **Step 3: Commit**

```bash
git add messages/en.json messages/th.json
git commit -m "feat: add login i18n keys"
```

---

## Task 3: Create login validator

**Files:**

- Create: `src/modules/auth/validators/login.ts`

**Why:** Zod validates that email is a valid email format and password is non-empty before the request reaches Supabase. Password is not complexity-checked at login — Supabase returns `invalid_credentials` on wrong password, and revealing complexity requirements at login would be a security anti-pattern (hints at account details).

- [ ] **Step 1: Create the file**

Create `src/modules/auth/validators/login.ts`:

```ts
import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export type LoginInput = z.infer<typeof loginSchema>;
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -30
```

Expected: no errors related to `validators/login.ts`

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/validators/login.ts
git commit -m "feat: add login validation schema"
```

---

## Task 4: Create login server action

**Files:**

- Create: `src/modules/auth/actions/login-user.ts`

**Why:** The server action handles all sensitive logic server-side: Zod validation, Turnstile verification, `signInWithPassword`, and locale-aware redirect. `verifyTurnstile` is self-contained — it accepts `string | null` so it cannot be called without a null-guard even if refactored. `isSafeNext` decodes the URL before validating to prevent backslash and percent-encoded bypass attacks (`/\evil.com`, `/%2Fevil.com`).

- [ ] **Step 1: Create the file**

Create `src/modules/auth/actions/login-user.ts`:

```ts
"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { serverEnv } from "@/config/env.server";
import { loginSchema } from "../validators/login";
import { logger } from "@/shared/lib/logger";
import { redirect } from "@/shared/lib/i18n/routing";
import { headers } from "next/headers";
import type { LoginResult } from "../types";

// Self-contained: accepts string | null so callers never need a separate null-guard
async function verifyTurnstile(token: string | null, ip: string | null): Promise<boolean> {
  if (!serverEnv.TURNSTILE_SECRET_KEY) return false; // no key = always block (use Cloudflare dev test key for local dev)
  if (!token) return false; // key present but token missing/empty = block

  const body: Record<string, string> = {
    secret: serverEnv.TURNSTILE_SECRET_KEY,
    response: token,
  };
  // Only pass remoteip when we have a trusted Vercel-injected IP — never a client-spoofable header
  if (ip) body.remoteip = ip;

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as { success: boolean; hostname: string };

  if (serverEnv.EXPECTED_HOSTNAME && data.hostname !== serverEnv.EXPECTED_HOSTNAME) {
    return false;
  }

  return data.success === true;
}

// Decodes before checking to block backslash (/\evil.com) and percent-encoded (%2F, %5C) bypasses
function isSafeNext(next: string | null): next is string {
  if (!next) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(next);
  } catch {
    return false; // malformed percent-encoding is always rejected
  }
  return /^\/[^/\\]/.test(decoded) || decoded === "/";
}

export async function loginUser(
  _prevState: LoginResult | null,
  formData: FormData
): Promise<LoginResult> {
  // 1. Zod validation
  const raw = {
    email: formData.get("email"),
    password: formData.get("password"),
  };

  const result = loginSchema.safeParse(raw);
  if (!result.success) {
    // Invalid format = can never match a real account
    return { success: false, error: "invalidCredentials" };
  }
  const input = result.data;

  // 2. Turnstile verification — verifyTurnstile handles null/empty internally
  const rawToken = formData.get("cf-turnstile-response");
  // x-vercel-forwarded-for is Vercel-injected and not spoofable by the client
  // Do NOT fall back to x-forwarded-for — it is client-controlled and could send a spoofed IP to Cloudflare
  const headersList = await headers();
  const ip = headersList.get("x-vercel-forwarded-for") ?? null;

  const isHuman = await verifyTurnstile(typeof rawToken === "string" ? rawToken : null, ip);
  if (!isHuman) {
    return { success: false, error: "invalidTurnstile" };
  }

  // 3. Sign in
  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (signInError) {
    if (signInError.code === "invalid_credentials") {
      return { success: false, error: "invalidCredentials" };
    }
    logger.error({ error: signInError }, "Supabase signInWithPassword failed");
    return { success: false, error: "serverError" };
  }

  // 4. Redirect — locale-aware, never returns to client
  // x-next-intl-locale is injected by next-intl middleware and is always present
  const locale = headersList.get("x-next-intl-locale") ?? "th";
  const next = formData.get("next");
  const nextPath = typeof next === "string" ? next : null;
  redirect({ href: isSafeNext(nextPath) ? nextPath : "/", locale });
  // unreachable — redirect() always throws, but TypeScript needs an explicit return
  return { success: false, error: "serverError" };
}
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -40
```

Expected: no errors. If `redirect` from next-intl's `createNavigation` complains about types, check `src/shared/lib/i18n/routing.ts` — the `redirect` export accepts a string path.

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/actions/login-user.ts
git commit -m "feat: add login server action with Turnstile and redirect"
```

---

## Task 5: Create OAuthButton component

**Files:**

- Create: `src/modules/auth/components/OAuthButton.tsx`

**Why:** One button per OAuth provider. Separated from `OAuthButtons` so each button is independently testable and the list is config-driven. Click handler calls `signInWithOAuth` on the browser Supabase client — this must be client-side because it triggers a browser redirect to Supabase's OAuth endpoint.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/components/OAuthButton.tsx`:

```tsx
"use client";

import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/shared/lib/supabase/client";

type Provider = "google";

type Props = {
  provider: Provider;
  labelKey: string;
  next?: string;
};

export default function OAuthButton({ provider, labelKey, next }: Props) {
  const t = useTranslations("auth");
  const locale = useLocale();

  async function handleClick() {
    const supabase = createClient();
    const callbackBase = `${window.location.origin}/${locale}/callback`;
    const redirectTo = next ? `${callbackBase}?next=${encodeURIComponent(next)}` : callbackBase;

    await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo },
    });
  }

  return (
    <button type="button" onClick={handleClick}>
      {t(labelKey)}
    </button>
  );
}
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/components/OAuthButton.tsx
git commit -m "feat: add OAuthButton component for client-side OAuth flow"
```

---

## Task 6: Create OAuthButtons component

**Files:**

- Create: `src/modules/auth/components/OAuthButtons.tsx`

**Why:** Centralises the list of OAuth providers in one `OAUTH_PROVIDERS` config array. Adding Facebook or LINE in the future = add one object to the array. `OAuthButtons` is the only component that imports `OAuthButton` — `LoginForm` imports `OAuthButtons`.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/components/OAuthButtons.tsx`:

```tsx
"use client";

import OAuthButton from "./OAuthButton";

const OAUTH_PROVIDERS = [
  { provider: "google" as const, labelKey: "googleLogin" },
  // { provider: "facebook" as const, labelKey: "facebookLogin" },
  // { provider: "line" as const, labelKey: "lineLogin" },
] as const;

type Props = {
  next?: string;
};

export default function OAuthButtons({ next }: Props) {
  return (
    <>
      {OAUTH_PROVIDERS.map(({ provider, labelKey }) => (
        <OAuthButton key={provider} provider={provider} labelKey={labelKey} next={next} />
      ))}
    </>
  );
}
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/components/OAuthButtons.tsx
git commit -m "feat: add OAuthButtons component with extensible provider config"
```

---

## Task 7: Create LoginForm component

**Files:**

- Create: `src/modules/auth/components/LoginForm.tsx`

**Why:** Client component that owns login form state via `useActionState`. `useSearchParams()` reads the `?next=` param from the URL — it's passed to the server action as a hidden field AND to `OAuthButtons` for the OAuth redirect URL. The `SubmitButton` is extracted into its own component so `useFormStatus()` can read the parent `<form>` state.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/components/LoginForm.tsx`:

```tsx
"use client";

import { useRef } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { Link } from "@/shared/lib/i18n/routing";
import { clientEnv } from "@/config/env.client";
import { loginUser } from "../actions/login-user";
import OAuthButtons from "./OAuthButtons";
import type { LoginResult } from "../types";

// Separate component so useFormStatus() reads the parent <form> state
function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");
  return (
    <button type="submit" disabled={pending}>
      {pending ? t("loggingIn") : t("loginButton")}
    </button>
  );
}

export default function LoginForm() {
  const t = useTranslations("auth");
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const turnstileRef = useRef<TurnstileInstance | undefined>(undefined);

  const [state, action] = useActionState<LoginResult | null, FormData>(loginUser, null);

  return (
    <form action={action}>
      {/* Pass ?next= to server action for post-login redirect */}
      {next && <input type="hidden" name="next" value={next} />}

      {/* Email */}
      <label htmlFor="email">{t("email")}</label>
      <input id="email" name="email" type="email" required />

      {/* Password */}
      <label htmlFor="password">{t("password")}</label>
      <input id="password" name="password" type="password" required />

      {/* Forgot password link */}
      <Link href="/forgot-password">{t("forgotPassword")}</Link>

      {/* Turnstile widget — resets automatically on token expiry */}
      {clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
        <Turnstile
          ref={turnstileRef}
          siteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
          onExpire={() => turnstileRef.current?.reset()}
        />
      )}

      {/* Server-side error */}
      {state?.success === false && <p role="alert">{t(`errors.${state.error}`)}</p>}

      <SubmitButton />

      {/* Divider */}
      <p>{t("orContinueWith")}</p>

      {/* OAuth buttons — pass next for post-OAuth redirect */}
      <OAuthButtons next={next ?? undefined} />

      {/* Link to register */}
      <p>
        {t("noAccount")} <Link href="/register">{t("registerTitle")}</Link>
      </p>
    </form>
  );
}
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -40
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/components/LoginForm.tsx
git commit -m "feat: add login form component with useActionState and OAuth"
```

---

## Task 8: Wire up page and export public API

**Files:**

- Modify: `src/modules/auth/index.ts`
- Modify: `app/[locale]/(auth)/login/page.tsx`

**Why:** `index.ts` is the module's public API — all consumers import from here, never from internal paths. The login page replaces its placeholder `<h1>` with `LoginForm`.

- [ ] **Step 1: Update index.ts**

Open `src/modules/auth/index.ts` and add the `LoginForm` export:

```ts
// Public API for auth module — other modules import from here only
export { default as RegisterForm } from "./components/RegisterForm";
export { default as LoginForm } from "./components/LoginForm";
```

- [ ] **Step 2: Update login page.tsx**

Replace `app/[locale]/(auth)/login/page.tsx` entirely with:

```tsx
import type { Metadata } from "next";
import { LoginForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Log In — RoomDee",
};

export default function LoginPage() {
  return <LoginForm />;
}
```

- [ ] **Step 3: Run full build to verify everything compiles**

```bash
pnpm build
```

Expected: build passes with no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
git add src/modules/auth/index.ts "app/[locale]/(auth)/login/page.tsx"
git commit -m "feat: wire up login page and export LoginForm from auth module"
```

---

## Commit Summary

| #   | Commit message                                                                     | What it does                                            |
| --- | ---------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 1   | `feat: add LoginResult type to auth module`                                        | TypeScript return type for server action                |
| 2   | `feat: add login i18n keys`                                                        | Thai + English strings for login UI                     |
| 3   | `feat: add login validation schema`                                                | Zod schema (email + non-empty password)                 |
| 4   | `feat: add login server action with Turnstile and redirect`                        | Core backend logic                                      |
| 5   | `feat: add OAuthButton component for client-side OAuth flow`                       | Single reusable OAuth button                            |
| 6   | `feat: add OAuthButtons component with extensible provider config`                 | Config-driven provider list                             |
| 7   | `feat: add login form component with useActionState and OAuth`                     | Form UI + React 19 state                                |
| 8   | `feat: wire up login page and export LoginForm from auth module`                   | Connect everything together                             |
| 9   | `fix(security): harden isValidNext against open redirect bypass in OAuth callback` | Fix backslash / percent-encoded bypass in callback page |

---

## Task 9: Harden `isValidNext()` in OAuth callback page

**Files:**

- Modify: `app/[locale]/(auth)/callback/page.tsx`

**Why:** The OAuth callback page is the last line of defense for the Google OAuth redirect path. Its current `isValidNext()` has the same bypass vulnerabilities as the original `isSafeNext()` — backslash (`/\evil.com`) and percent-encoded double-slash (`/%2Fevil.com`) both pass the `!path.includes("//")` check. This is the only place in the OAuth flow where the `next` parameter is validated before the browser is redirected.

- [ ] **Step 1: Update `isValidNext()` in the callback page**

Open `app/[locale]/(auth)/callback/page.tsx`. Find:

```ts
function isValidNext(path: string | null): path is string {
  if (!path) return false;
  return path.startsWith("/") && !path.includes("//");
}
```

Replace with:

```ts
// Decodes before checking to block backslash (/\evil.com) and percent-encoded (%2F, %5C) bypasses
function isValidNext(path: string | null): path is string {
  if (!path) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false; // malformed percent-encoding is always rejected
  }
  return /^\/[^/\\]/.test(decoded) || decoded === "/";
}
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 3: Commit**

```bash
git add "app/[locale]/(auth)/callback/page.tsx"
git commit -m "fix(security): harden isValidNext against open redirect bypass in OAuth callback"
```

---

## Out of Scope

- Styling — layout and visual design applied later per Figma reference
- Forgot password page — separate ticket
- Client-side inline field validation — deferred (same decision as register)
- Additional OAuth providers (Facebook, LINE, Apple) — add one object to `OAUTH_PROVIDERS` in `OAuthButtons.tsx` when needed
