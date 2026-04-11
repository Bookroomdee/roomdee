# Forgot Password + Reset Password Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `/forgot-password` (email form + Turnstile → send reset email) and `/reset-password` (detect Supabase `PASSWORD_RECOVERY` event → set new password) as auth flows extending the existing `src/modules/auth` module.

**Architecture:** `ForgotPasswordForm` uses `useActionState` with a server action (`sendForgotPasswordEmail`) that verifies Turnstile, validates the email with Zod, calls `supabase.auth.resetPasswordForEmail`, and always returns `{ success: true }` to prevent email enumeration — the only surfaced error is `invalidTurnstile`. `ResetPasswordForm` is a pure client component that listens for Supabase's `PASSWORD_RECOVERY` event via `onAuthStateChange`, validates passwords inline, then calls `supabase.auth.updateUser({ password })` directly on the browser client (no server action — the recovery session lives only in the browser). On success, redirects to `/` via `useRouter` from next-intl. Both pages live in `app/[locale]/(auth)/` and inherit the existing centered card layout.

**PKCE Callback:** `@supabase/ssr` uses PKCE by default — reset email links contain `?code=xxx` (not a hash token). The code must be explicitly exchanged for a session via a server-side Route Handler (`/auth/callback`) before the browser has a valid recovery session. Without this route, `ResetPasswordForm` waits 5 seconds then shows "expired". The `redirectTo` in server actions must point to `/auth/callback`, not directly to `/reset-password`.

**⚠️ PASSWORD_RECOVERY event does NOT fire after server-side code exchange.** `exchangeCodeForSession` runs on the server Supabase client — the `PASSWORD_RECOVERY` event fires there, but no subscriber exists on the server. The browser then receives only `SIGNED_IN`/`INITIAL_SESSION` events, never `PASSWORD_RECOVERY`. `ResetPasswordForm` must NOT rely on `onAuthStateChange` to enter the form state. Instead, the callback route appends `?type=recovery` to the redirect URL, and `ResetPasswordForm` reads `useSearchParams()` to initialise `pageState` as `"form"` immediately. `onAuthStateChange` is kept as a fallback only for legacy hash-token links (no code param).

**Tech Stack:** Next.js 16 App Router, React 19 `useActionState` / `useFormStatus`, Supabase Auth (browser client for `updateUser`, server client for `resetPasswordForEmail`), Zod, Cloudflare Turnstile (`@marsidev/react-turnstile`), next-intl

---

## File Map

| File                                                     | Action        | Responsibility                                                                                                                                            |
| -------------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `messages/en.json`                                       | Modify ×2     | Task 1 adds i18n keys for both pages; Task 8 adds `"rateLimitExceeded"` key                                                                               |
| `messages/th.json`                                       | Modify ×2     | Task 1 adds i18n keys for both pages; Task 8 adds `"rateLimitExceeded"` key                                                                               |
| `src/modules/auth/types.ts`                              | Modify        | Add `ForgotPasswordResult` type                                                                                                                           |
| `src/modules/auth/validators/password-reset.ts`          | Create        | Zod schema: email validation for forgot-password                                                                                                          |
| `src/config/env.server.ts`                               | Modify        | Add required `APP_URL` env var (fixes FIND-001: open redirect via spoofable `origin` header)                                                              |
| `src/modules/auth/actions/send-forgot-password-email.ts` | Create        | Server action with `redirectTo → /auth/callback` (correct from the start)                                                                                 |
| `src/modules/auth/components/ForgotPasswordForm.tsx`     | Create        | Email form + Turnstile + success confirmation state                                                                                                       |
| `src/modules/auth/components/ResetPasswordForm.tsx`      | Create        | Reads `?type=recovery` via `useSearchParams`; `useMemo` client; session guard in `handleSubmit`                                                           |
| `src/modules/auth/index.ts`                              | Modify        | Export both new form components                                                                                                                           |
| `app/[locale]/(auth)/forgot-password/page.tsx`           | Create        | Route page — imports `ForgotPasswordForm`                                                                                                                 |
| `app/[locale]/(auth)/reset-password/page.tsx`            | Create        | Route page — wraps `ResetPasswordForm` in `<Suspense>` (required by `useSearchParams`)                                                                    |
| `app/[locale]/(auth)/auth/callback/route.ts`             | Create        | PKCE code exchange — exchanges `?code=` for session, whitelists locale, appends `?type=recovery`, redirects to `/reset-password`                          |
| `src/modules/auth/actions/send-forgot-password-email.ts` | Modify        | Update `redirectTo` to point to `/auth/callback` instead of `/reset-password` directly                                                                    |
| `src/modules/settings/actions/send-password-reset.ts`    | Rename+Modify | Renamed from `sendPasswordReset.ts` (kebab-case); update `redirectTo` to `/auth/callback`; fix hardcoded rate-limit error → i18n key; log Supabase errors |
| `src/modules/settings/types.ts`                          | Modify        | Narrow `PasswordResetState.error` from `string` to typed union `"rateLimitExceeded"`                                                                      |
| `src/modules/auth/actions/reset-password.ts`             | Create        | Server action: Zod validation + session guard + `updateUser` (Task 9 — server-side password enforcement)                                                  |
| `src/shared/middleware/rate-limit.ts`                    | Modify        | Add `/auth/callback` to rate limiter with dedicated `"passwordResetCallback"` bucket                                                                      |
| `messages/en.json`                                       | Modify        | Add i18n keys for both pages + `"rateLimitExceeded"` under `auth.errors`                                                                                  |
| `messages/th.json`                                       | Modify        | Add i18n keys for both pages + `"rateLimitExceeded"` under `auth.errors`                                                                                  |

**No changes needed to:**

- `src/shared/middleware/auth.ts` — `forgot-password` already in `isAuthRoute()`; `reset-password` intentionally NOT added (users must be able to follow email links even when currently logged in); `/auth/callback` also NOT added — its URL is `/[locale]/auth/callback` which the existing regex (`/(locale)/(login|register|...)`) does not match, so authenticated users are not redirected away and can complete the PKCE exchange correctly
- `proxy.ts` — no changes needed

---

## ⚠️ Supabase Dashboard: Required Before Testing

Before the reset link works end-to-end, add the redirect URL to Supabase:

1. **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs**
2. Add:
   - `http://localhost:3000/*/auth/callback` (development)
   - `https://yourdomain.com/*/auth/callback` (production)

Without this, Supabase will reject the `redirectTo` URL and the reset email link will not work. Do NOT add `/*/reset-password` — the callback route is the correct target, not the page directly.

---

## Task 1: Add i18n keys

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

**Why:** All user-visible strings go through next-intl. Both pages need keys for titles, labels, buttons, success states, and errors. Add them all now so components can reference them from the start without re-opening these files later.

- [ ] **Step 1: Add keys to `messages/en.json`**

Open `messages/en.json`. Inside the `"auth"` object, add these keys alongside the existing ones:

```json
"forgotPasswordTitle": "Forgot Password",
"forgotPasswordSubtitle": "Enter your email and we'll send you a reset link.",
"sendResetLink": "Send Reset Link",
"sendingResetLink": "Sending...",
"checkYourEmailTitle": "Check your inbox",
"checkYourEmailMessage": "If an account exists for that email, we've sent a password reset link. Check your spam folder too.",
"resetPasswordTitle": "Set New Password",
"newPassword": "NEW PASSWORD",
"confirmNewPassword": "CONFIRM NEW PASSWORD",
"savePassword": "Save New Password",
"savingPassword": "Saving...",
"verifyingLink": "Verifying reset link...",
"requestNewLink": "Request a new link",
"backToLogin": "Back to login"
```

Add these two keys inside `"auth"."errors"` (alongside existing ones):

```json
"resetLinkExpired": "This reset link has expired or is invalid.",
"resetPasswordFailed": "Failed to update password. Please try again."
```

The full `auth.errors` object in `en.json` after the change:

```json
"errors": {
  "invalidTurnstile": "Security check failed. Please try again.",
  "serverError": "Something went wrong. Please try again.",
  "validationError": "Please check your input and try again.",
  "invalidCredentials": "Incorrect email or password",
  "resetLinkExpired": "This reset link has expired or is invalid.",
  "resetPasswordFailed": "Failed to update password. Please try again."
}
```

- [ ] **Step 2: Add keys to `messages/th.json`**

Open `messages/th.json`. Inside the `"auth"` object, add these keys alongside the existing ones:

```json
"forgotPasswordTitle": "ลืมรหัสผ่าน",
"forgotPasswordSubtitle": "กรอกอีเมลของคุณ แล้วเราจะส่งลิงก์รีเซ็ตไปให้",
"sendResetLink": "ส่งลิงก์รีเซ็ต",
"sendingResetLink": "กำลังส่ง...",
"checkYourEmailTitle": "ตรวจสอบกล่องจดหมาย",
"checkYourEmailMessage": "หากมีบัญชีที่ตรงกับอีเมลนั้น เราได้ส่งลิงก์รีเซ็ตรหัสผ่านไปแล้ว ลองตรวจดูโฟลเดอร์สแปมด้วยนะครับ",
"resetPasswordTitle": "ตั้งรหัสผ่านใหม่",
"newPassword": "รหัสผ่านใหม่",
"confirmNewPassword": "ยืนยันรหัสผ่านใหม่",
"savePassword": "บันทึกรหัสผ่านใหม่",
"savingPassword": "กำลังบันทึก...",
"verifyingLink": "กำลังตรวจสอบลิงก์...",
"requestNewLink": "ขอลิงก์ใหม่",
"backToLogin": "กลับไปเข้าสู่ระบบ"
```

Add these two keys inside `"auth"."errors"`:

```json
"resetLinkExpired": "ลิงก์รีเซ็ตหมดอายุหรือไม่ถูกต้อง",
"resetPasswordFailed": "ไม่สามารถอัปเดตรหัสผ่านได้ กรุณาลองใหม่"
```

The full `auth.errors` object in `th.json` after the change:

```json
"errors": {
  "invalidTurnstile": "การตรวจสอบความปลอดภัยล้มเหลว กรุณาลองใหม่",
  "serverError": "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง",
  "validationError": "กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง",
  "invalidCredentials": "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
  "resetLinkExpired": "ลิงก์รีเซ็ตหมดอายุหรือไม่ถูกต้อง",
  "resetPasswordFailed": "ไม่สามารถอัปเดตรหัสผ่านได้ กรุณาลองใหม่"
}
```

- [ ] **Step 3: Commit**

```bash
git add messages/en.json messages/th.json
git commit -m "feat: add forgot-password and reset-password i18n keys"
```

---

## Task 2: Add `ForgotPasswordResult` type

**Files:**

- Modify: `src/modules/auth/types.ts`

**Why:** `useActionState` in `ForgotPasswordForm` needs a typed return value. `ForgotPasswordResult` has `success: true` (no data — we don't return the email to avoid leaking enumeration state) and one possible error: `invalidTurnstile`. The action never returns `serverError` — even when Supabase fails internally, it returns `success: true` to prevent email enumeration.

- [ ] **Step 1: Open `src/modules/auth/types.ts` and append**

The full file after the change:

```ts
export type RegisterResult =
  | { success: true; email: string }
  | { success: false; error: "invalidTurnstile" | "serverError" | "validationError" };

export type LoginResult = {
  success: false;
  error: "invalidCredentials" | "invalidTurnstile" | "serverError";
};

// success: true even when the email is not in the system — prevents email enumeration.
// Only surfaces invalidTurnstile (bot protection failure is not sensitive).
export type ForgotPasswordResult =
  | { success: true }
  | { success: false; error: "invalidTurnstile" };
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/types.ts
git commit -m "feat: add ForgotPasswordResult type to auth module"
```

---

## Task 3: Create forgot-password Zod validator

**Files:**

- Create: `src/modules/auth/validators/password-reset.ts`

**Why:** The server action needs Zod to validate the email format before calling Supabase. If format is invalid, the action silently returns `success: true` (not calling Supabase at all) — Zod is just a guard against malformed data, not a security gate.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/validators/password-reset.ts`:

```ts
import { z } from "zod";

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -20
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/validators/password-reset.ts
git commit -m "feat: add forgot-password Zod validator"
```

---

## Task 4: Add `APP_URL` env var + Create `sendForgotPasswordEmail` server action

**Files:**

- Modify: `src/config/env.server.ts`
- Create: `src/modules/auth/actions/send-forgot-password-email.ts`

**Why:** The `redirectTo` URL embedded in the reset email must come from a trusted server-side source — NOT from the `origin` request header. The `origin` header can be spoofed in direct API calls (e.g., via curl), allowing an attacker to make Supabase send a reset email with a malicious link that steals the recovery token (FIND-001, CVSS 7.4). `APP_URL` is a Zod-validated env var set once per environment and cannot be influenced by request data. `verifyTurnstile` is kept local (same as `login-user.ts`) because only 2 callers exist, below the 3+ shared-util threshold. Locale is validated against the known locales to prevent path injection (FIND-002).

- [ ] **Step 1: Add `APP_URL` to `src/config/env.server.ts`**

Open `src/config/env.server.ts`. Add `APP_URL` as a required field:

```ts
import "server-only";

import { z } from "zod";

const serverEnvSchema = z.object({
  // --- Required: app won't start without these ---
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().default(5432),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  UPSTASH_REDIS_REST_URL: z.string().url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  CRON_SECRET: z.string().min(1),
  ENCRYPTION_KEY: z.string().min(32),
  // Base URL of the app — used to build absolute redirectTo URLs for Supabase emails.
  // Development: http://localhost:3000  |  Production: https://roomdee.com
  APP_URL: z.string().url(),

  // --- Required for Turnstile hostname validation (FIND-005: prevent hostname bypass) ---
  EXPECTED_HOSTNAME: z.string().min(1),
  CLOUDINARY_API_KEY: z.string().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().min(1).optional(),
  OPN_SECRET_KEY: z.string().min(1).optional(),
  OPN_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
  CHANNEX_API_KEY: z.string().min(1).optional(),
});

const parsed = serverEnvSchema.parse(process.env);

export const serverEnv = {
  ...parsed,
  EXPECTED_HOSTNAME: parsed.EXPECTED_HOSTNAME,
  DATABASE_URL: `postgresql://${parsed.DB_USER}:${encodeURIComponent(parsed.DB_PASSWORD)}@${parsed.DB_HOST}:${parsed.DB_PORT}/${parsed.DB_NAME}`,
};
```

Then add `APP_URL` to your `.env.local`:

```bash
APP_URL=http://localhost:3000
```

- [ ] **Step 2: Create `send-forgot-password-email.ts`**

Create `src/modules/auth/actions/send-forgot-password-email.ts`:

```ts
"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { serverEnv } from "@/config/env.server";
import { headers } from "next/headers";
import { forgotPasswordSchema } from "../validators/password-reset";
import { logger } from "@/shared/lib/logger";
import type { ForgotPasswordResult } from "../types";

// Kept local — identical to login-user.ts. Only 2 callers total, below the 3+ shared-util threshold.
async function verifyTurnstile(token: string | null, ip: string | null): Promise<boolean> {
  if (!serverEnv.TURNSTILE_SECRET_KEY) return false;
  if (!token) return false;

  const body: Record<string, string> = {
    secret: serverEnv.TURNSTILE_SECRET_KEY,
    response: token,
  };
  if (ip) body.remoteip = ip;

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });

  const data = (await res.json()) as { success: boolean; hostname: string };
  if (serverEnv.EXPECTED_HOSTNAME && data.hostname !== serverEnv.EXPECTED_HOSTNAME) return false;
  return data.success === true;
}

export async function sendForgotPasswordEmail(
  _prevState: ForgotPasswordResult | null,
  formData: FormData
): Promise<ForgotPasswordResult> {
  const headersList = await headers();

  // 1. Verify Turnstile first — block bots before any Supabase work
  const rawToken = formData.get("cf-turnstile-response");
  // x-vercel-forwarded-for is Vercel-injected (not spoofable by the client).
  // Never fall back to x-forwarded-for — it is client-controlled.
  const ip = headersList.get("x-vercel-forwarded-for") ?? null;
  const isHuman = await verifyTurnstile(typeof rawToken === "string" ? rawToken : null, ip);
  if (!isHuman) {
    return { success: false, error: "invalidTurnstile" };
  }

  // 2. Validate email format — silently succeed on invalid format to prevent enumeration
  const raw = { email: formData.get("email") };
  const result = forgotPasswordSchema.safeParse(raw);
  if (!result.success) {
    return { success: true };
  }

  // 3. Build locale-aware redirectTo URL using trusted APP_URL env var (never the origin header).
  // APP_URL is server-validated at startup — cannot be influenced by request data (FIND-001 fix).
  // Locale is validated against known values to prevent path injection (FIND-002 fix).
  const rawLocale = headersList.get("x-next-intl-locale");
  const locale = rawLocale === "en" ? "en" : "th";
  const redirectTo = `${serverEnv.APP_URL}/${locale}/auth/callback`;

  // 4. Send reset email — always return success to prevent email enumeration
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(result.data.email, { redirectTo });
  if (error) {
    // Log internally but never surface — revealing failure tells the attacker the email exists
    logger.error({ error }, "resetPasswordForEmail failed");
  }

  return { success: true };
}
```

- [ ] **Step 3: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -40
```

Expected: no errors. If you see `APP_URL` validation error, make sure `.env.local` has `APP_URL=http://localhost:3000`.

- [ ] **Step 4: Commit**

```bash
git add src/config/env.server.ts src/modules/auth/actions/send-forgot-password-email.ts
git commit -m "feat: add sendForgotPasswordEmail server action with APP_URL-based redirect"
```

---

## Task 5: Create `ForgotPasswordForm` component

**Files:**

- Create: `src/modules/auth/components/ForgotPasswordForm.tsx`

**Why:** Client component that owns form state via `useActionState`. On `success: true`, the form is swapped for a confirmation message — same pattern as `RegisterConfirmation`. `SubmitButton` is a separate child component so `useFormStatus()` can read the parent `<form>` transition state — same pattern as `LoginForm` and `RegisterForm`.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/components/ForgotPasswordForm.tsx`:

```tsx
"use client";

import { useRef } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { Link } from "@/shared/lib/i18n/routing";
import { clientEnv } from "@/config/env.client";
import { sendForgotPasswordEmail } from "../actions/send-forgot-password-email";
import type { ForgotPasswordResult } from "../types";

// Separate component so useFormStatus() reads the parent <form> transition state
function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");
  return (
    <button type="submit" disabled={pending}>
      {pending ? t("sendingResetLink") : t("sendResetLink")}
    </button>
  );
}

export default function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const turnstileRef = useRef<TurnstileInstance | undefined>(undefined);
  const [state, action] = useActionState<ForgotPasswordResult | null, FormData>(
    sendForgotPasswordEmail,
    null
  );

  // Success: swap form for confirmation (shown even when email not in system — prevents enumeration)
  if (state?.success === true) {
    return (
      <div>
        <h1>{t("checkYourEmailTitle")}</h1>
        <p>{t("checkYourEmailMessage")}</p>
        <Link href="/login">{t("backToLogin")}</Link>
      </div>
    );
  }

  return (
    <form action={action}>
      <h1>{t("forgotPasswordTitle")}</h1>
      <p>{t("forgotPasswordSubtitle")}</p>

      <label htmlFor="email">{t("email")}</label>
      <input id="email" name="email" type="email" required />

      {/* Turnstile widget — resets automatically on token expiry */}
      {clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
        <Turnstile
          ref={turnstileRef}
          siteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
          onExpire={() => turnstileRef.current?.reset()}
        />
      )}

      {/* Only surfaced error: Turnstile failure */}
      {state?.success === false && <p role="alert">{t(`errors.${state.error}`)}</p>}

      <SubmitButton />

      <Link href="/login">{t("backToLogin")}</Link>
    </form>
  );
}
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -40
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/components/ForgotPasswordForm.tsx
git commit -m "feat: add ForgotPasswordForm component"
```

---

## Task 6: Create `ResetPasswordForm` component

**Files:**

- Create: `src/modules/auth/components/ResetPasswordForm.tsx`

**Why:** `updateUser` MUST be called on the browser Supabase client — the `PASSWORD_RECOVERY` session is established in the browser after the `/auth/callback` route exchanges the PKCE code server-side and sets the session cookie. A server action cannot access this session because it lives only in the browser. Password validation is done inline before calling `updateUser`, mapping to the existing `auth.validation.*` i18n keys to give specific per-field feedback. `SubmitButton` is a separate child component so `useFormStatus()` can read the parent `<form>` transition state — React 19 explicitly supports `useFormStatus` with async client functions passed to `form action`, not just server actions.

**Key design decisions:**

- `pageState` is always initialised as `"loading"` (safe server-side default). `useSearchParams()` is read **inside `useEffect`** on the client only — if `?type=recovery` is present, `pageState` is immediately set to `"form"`. Reading `useSearchParams()` at component level would cause a server/client hydration mismatch because the server has no query params at render time.
- `createClient()` is wrapped in `useMemo` — `createBrowserClient` must not be called on every render, as React StrictMode double-invokes components and would create two client instances with two separate `onAuthStateChange` subscriptions.
- The 15-second timeout is a last-resort guard for expired/invalid links. When arriving via the callback route (`?type=recovery`), `setPageState("form")` fires inside `useEffect` before the timeout — the timeout never triggers for the happy path.
- `handleSubmit` calls `supabase.auth.getUser()` before `updateUser` — guards against a forged `?type=recovery` URL rendering the form without a real recovery session.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/components/ResetPasswordForm.tsx`:

```tsx
"use client";

import { useState, useEffect, useMemo } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { useRouter, Link } from "@/shared/lib/i18n/routing";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/shared/lib/supabase/client";

type PageState = "loading" | "form" | "expired";

// Separate component so useFormStatus() reads the parent <form> transition state.
// React 19 supports useFormStatus with async client functions (not just server actions).
function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");
  return (
    <button type="submit" disabled={pending}>
      {pending ? t("savingPassword") : t("savePassword")}
    </button>
  );
}

export default function ResetPasswordForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const searchParams = useSearchParams();

  // useMemo prevents createBrowserClient from being called on every render.
  // React StrictMode double-invokes components — without memoisation, two client
  // instances would each register an onAuthStateChange subscription (memory leak).
  const supabase = useMemo(() => createClient(), []);

  // Always initialise as "loading" — safe server-side default prevents hydration mismatch.
  // useSearchParams() returns null on the server, so reading it at component level would
  // produce "loading" on server but "form" on client → React hydration error.
  const [pageState, setPageState] = useState<PageState>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Read ?type=recovery on the client only — avoids server/client mismatch.
    // Set by the /auth/callback route after a successful PKCE code exchange.
    if (searchParams.get("type") === "recovery") {
      setPageState("form");
    }

    // Fallback for legacy hash-token flow — PASSWORD_RECOVERY fires if Supabase sends
    // a hash-based link instead of a PKCE ?code= link.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setPageState("form");
      }
    });

    // Last-resort guard: if still loading after 15 seconds, the link is expired or invalid.
    // When arriving via callback (?type=recovery), setPageState("form") runs above first — timeout never triggers.
    const timeout = setTimeout(() => {
      setPageState((prev) => (prev === "loading" ? "expired" : prev));
    }, 15000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, [supabase, searchParams]);

  async function handleSubmit(formData: FormData) {
    setError(null);

    const password = (formData.get("password") as string | null) ?? "";
    const confirmPassword = (formData.get("confirmPassword") as string | null) ?? "";

    // Client-side validation — maps to existing auth.validation.* i18n keys
    if (password.length < 8) {
      setError(t("validation.passwordMin"));
      return;
    }
    if (!/[A-Z]/.test(password)) {
      setError(t("validation.passwordUppercase"));
      return;
    }
    if (!/[0-9]/.test(password)) {
      setError(t("validation.passwordNumber"));
      return;
    }
    if (!/[!@#$%^&*]/.test(password)) {
      setError(t("validation.passwordSpecial"));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("validation.passwordMismatch"));
      return;
    }

    // Guard: verify a real recovery session exists before calling updateUser.
    // Without this, anyone can craft /reset-password?type=recovery and reach the form
    // without a valid session — updateUser would fail, but the form acts as a phishing surface.
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setPageState("expired");
      return;
    }

    // updateUser uses the shared browser client — recovery session is browser-only at this point
    const { error: updateError } = await supabase.auth.updateUser({ password });

    if (updateError) {
      setError(t("errors.resetPasswordFailed"));
      return;
    }

    // Supabase keeps the session active after updateUser — redirect to home directly
    router.push("/");
  }

  if (pageState === "loading") {
    return <p>{t("verifyingLink")}</p>;
  }

  if (pageState === "expired") {
    return (
      <div>
        <p role="alert">{t("errors.resetLinkExpired")}</p>
        <Link href="/forgot-password">{t("requestNewLink")}</Link>
      </div>
    );
  }

  return (
    <form action={handleSubmit}>
      <h1>{t("resetPasswordTitle")}</h1>

      <label htmlFor="password">{t("newPassword")}</label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="new-password"
        maxLength={128}
        required
      />

      <label htmlFor="confirmPassword">{t("confirmNewPassword")}</label>
      <input
        id="confirmPassword"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        maxLength={128}
        required
      />

      {error && <p role="alert">{error}</p>}

      <SubmitButton />
    </form>
  );
}
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -40
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/components/ResetPasswordForm.tsx
git commit -m "feat: add ResetPasswordForm component with PASSWORD_RECOVERY listener"
```

---

## Task 7: Create route pages and wire up module exports

**Files:**

- Create: `app/[locale]/(auth)/forgot-password/page.tsx`
- Create: `app/[locale]/(auth)/reset-password/page.tsx`
- Modify: `src/modules/auth/index.ts`

**Why:** Route pages are thin wrappers — they import from the module's public API (`@/modules/auth`), never from internal paths. `index.ts` is the single gate for what the module exposes to the rest of the app.

- [ ] **Step 1: Create `forgot-password/page.tsx`**

Create `app/[locale]/(auth)/forgot-password/page.tsx`:

```tsx
import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Forgot Password — RoomDee",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
```

- [ ] **Step 2: Create `reset-password/page.tsx`**

Create `app/[locale]/(auth)/reset-password/page.tsx`:

```tsx
import { Suspense } from "react";
import type { Metadata } from "next";
import { ResetPasswordForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Reset Password — RoomDee",
};

export default function ResetPasswordPage() {
  // <Suspense> is required because ResetPasswordForm calls useSearchParams().
  // Without it, Next.js throws at build time and the route opts out of static rendering.
  // fallback={null} is safe — ResetPasswordForm renders its own "Verifying link…" loading state.
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
```

- [ ] **Step 3: Update `src/modules/auth/index.ts`**

Replace the entire file with:

```ts
// Public API for auth module — other modules import from here only
export { default as RegisterForm } from "./components/RegisterForm";
export { default as LoginForm } from "./components/LoginForm";
export { default as ForgotPasswordForm } from "./components/ForgotPasswordForm";
export { default as ResetPasswordForm } from "./components/ResetPasswordForm";
```

- [ ] **Step 4: Run full build**

```bash
pnpm build
```

Expected: build passes with zero TypeScript errors. If you see errors, check that i18n keys from Task 1 were added correctly and that all import paths match exactly.

- [ ] **Step 5: Commit**

```bash
git add "app/[locale]/(auth)/forgot-password/page.tsx" "app/[locale]/(auth)/reset-password/page.tsx" src/modules/auth/index.ts
git commit -m "feat: add forgot-password and reset-password route pages"
```

---

---

## Task 8: Create Auth Callback Route (PKCE code exchange)

**Files:**

- Create: `app/[locale]/(auth)/auth/callback/route.ts`
- Modify: `src/modules/auth/actions/send-forgot-password-email.ts`
- Modify: `src/modules/settings/actions/sendPasswordReset.ts`

**Why:** `@supabase/ssr` uses PKCE by default. When Supabase sends a reset email, the link contains `?code=xxx` in the query params — not a hash token. The browser Supabase client does NOT automatically exchange this code. A server-side Route Handler must call `supabase.auth.exchangeCodeForSession(code)` to trade the code for a real session. Only after that exchange does the `PASSWORD_RECOVERY` event fire in `ResetPasswordForm`. Without this route, the form stays in `loading` for 5 seconds, then shows "expired". The `redirectTo` in both server actions also needs to change from pointing directly at `/reset-password` to pointing at `/auth/callback` so Supabase sends the code there first.

- [ ] **Step 1: Create `app/[locale]/(auth)/auth/callback/route.ts`**

```ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";

// Route Handler — Supabase redirects here after user clicks the reset email link.
// ?code= is the PKCE authorization code that must be exchanged for a session server-side.
// NOTE: PASSWORD_RECOVERY event fires on the server client (no subscriber) — it does NOT
// propagate to the browser. Instead, we append ?type=recovery so ResetPasswordForm
// can initialise in "form" state immediately via useSearchParams().
export async function GET(request: NextRequest) {
  const { searchParams, origin, pathname } = new URL(request.url);
  const code = searchParams.get("code");

  // Whitelist locale — same guard as send-forgot-password-email.ts (FIND-002 fix).
  // Prevents a crafted URL like /malicious/auth/callback from injecting arbitrary path segments.
  const rawLocale = pathname.split("/")[1];
  const locale = rawLocale === "en" ? "en" : "th";

  let exchangeSucceeded = false;

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      // Log internally — redirect without ?type=recovery so form starts in "expired" state
      // rather than flashing the password form before the session guard triggers.
      logger.warn({ action: "pkce.exchange", msg: error.message });
    } else {
      exchangeSucceeded = true;
    }
  }

  // Only append ?type=recovery when exchange actually succeeded — prevents a brief
  // "form" flash for users with expired or already-used codes.
  const resetUrl = new URL(`/${locale}/reset-password`, origin);
  if (exchangeSucceeded) {
    resetUrl.searchParams.set("type", "recovery");
  }
  return NextResponse.redirect(resetUrl);
}
```

- [ ] **Step 2: Update `redirectTo` in `sendPasswordReset.ts`**

Open `src/modules/settings/actions/sendPasswordReset.ts`. Same change:

```ts
// Before
const redirectTo = `${serverEnv.APP_URL}/${locale}/reset-password`;

// After
const redirectTo = `${serverEnv.APP_URL}/${locale}/auth/callback`;
```

- [ ] **Step 3: Add rate limit for `/auth/callback`**

Open `src/shared/middleware/rate-limit.ts`. Add a dedicated bucket for the callback endpoint — do NOT reuse the `"auth"` bucket (login/register), as sharing it would allow callback spam to lock out legitimate login attempts.

Add to the `RATE_LIMITS` object:

```ts
passwordResetCallback: { requests: 3, window: "5 m" },
```

Then in `getRateLimitKey()`, add:

```ts
if (pathname.includes("/auth/callback")) return "passwordResetCallback";
```

This matches the `"forgotPassword"` limit (3 req / 5 min) — appropriate since one valid PKCE code exchange per reset attempt is all that should ever be needed.

- [ ] **Step 4: Fix hardcoded error string in `sendPasswordReset.ts`**

Open `src/modules/settings/actions/sendPasswordReset.ts`. The rate-limit exceeded path currently returns a hardcoded English string:

```ts
// Before — hardcoded string, not localizable, violates project convention
return { success: false, error: "Please wait before requesting another reset email" };
```

Change to an i18n key (consistent with all other auth actions):

```ts
// After
return { success: false, error: "rateLimitExceeded" };
```

Then open `src/modules/settings/types.ts`. The current `PasswordResetState` uses an untyped `error?: string` — narrow it to a typed union so TypeScript catches any typo in the returned key:

```ts
// Before
export type PasswordResetState = {
  success: boolean;
  error?: string;
};

// After
export type PasswordResetState = {
  success: boolean;
  error?: "rateLimitExceeded";
};
```

- [ ] **Step 5: Add `rateLimitExceeded` i18n keys**

In `messages/en.json`, inside `auth.errors`:

```json
"rateLimitExceeded": "Please wait before requesting another reset email."
```

In `messages/th.json`, inside `auth.errors`:

```json
"rateLimitExceeded": "กรุณารอสักครู่ก่อนขอลิงก์รีเซ็ตอีกครั้ง"
```

- [ ] **Step 6: Update Supabase Dashboard Redirect URLs**

Go to **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs**.

Remove the old `/reset-password` entries and add:

- `http://localhost:3000/*/auth/callback` (development)
- `https://yourdomain.com/*/auth/callback` (production)

- [ ] **Step 7: Verify end-to-end**

1. Go to `/forgot-password`, submit email
2. Click the link in the email
3. Should land on `/reset-password` with the password form visible immediately (not "expired")
4. Set a new password → should redirect to `/`

- [ ] **Step 8: Commit**

```bash
git add "app/[locale]/(auth)/auth/callback/route.ts" \
  src/modules/settings/actions/sendPasswordReset.ts \
  src/modules/settings/types.ts \
  src/shared/middleware/rate-limit.ts \
  messages/en.json \
  messages/th.json
git commit -m "fix: add auth callback route for PKCE code exchange"
```

---

## Commit Summary

| #   | Commit message                                                                 | What it does                                                                                       |
| --- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| 1   | `feat: add forgot-password and reset-password i18n keys`                       | Thai + English strings for both pages                                                              |
| 2   | `feat: add ForgotPasswordResult type to auth module`                           | TypeScript return type for server action                                                           |
| 3   | `feat: add forgot-password Zod validator`                                      | Email validation schema                                                                            |
| 4   | `feat: add sendForgotPasswordEmail server action with APP_URL-based redirect`  | Env var + server action (fixes FIND-001 open redirect)                                             |
| 5   | `feat: add ForgotPasswordForm component`                                       | Forgot-password form UI + success state                                                            |
| 6   | `feat: add ResetPasswordForm component with PASSWORD_RECOVERY listener`        | Reset-password form — reads `?type=recovery` from URL, `useMemo` client, 15s timeout               |
| 7   | `feat: add forgot-password and reset-password route pages`                     | Wire everything together                                                                           |
| 8   | `fix: add auth callback route for PKCE code exchange`                          | Callback route (locale whitelist, `?type=recovery`, dedicated rate limit, session guard, i18n fix) |
| 9   | `fix: bypass Turnstile when TURNSTILE_SECRET_KEY is absent`                    | Task 9 fix 1 — dev/staging Turnstile bypass                                                        |
| 10  | `refactor: rename sendPasswordReset.ts to kebab-case + log Supabase errors`    | Task 9 fix 6+8 — rename convention + error logging                                                 |
| 11  | `fix: use APP_URL for callback redirect + log missing code param`              | Task 9 fix 2 — open redirect via spoofed Host header                                               |
| 12  | `fix(security): server-side password validation + session revocation on reset` | Task 9 fixes 3+4+5+7+8 — server action, signOut global, state guard, Turnstile reset               |

---

## Task 9: Security Hardening (post-review fixes)

**Files:**

- Modify: `src/modules/auth/actions/send-forgot-password-email.ts`
- Modify: `app/[locale]/(auth)/auth/callback/route.ts`
- Modify: `src/modules/settings/actions/sendPasswordReset.ts` → renamed to `send-password-reset.ts`
- Modify: `src/modules/settings/components/AccountSection.tsx`
- Create: `src/modules/auth/actions/reset-password.ts`
- Modify: `src/modules/auth/validators/password-reset.ts`
- Modify: `src/modules/auth/types.ts`
- Modify: `src/modules/auth/components/ResetPasswordForm.tsx`
- Modify: `src/modules/auth/components/ForgotPasswordForm.tsx`

**Why:** Three rounds of parallel security/code/debug review found the following issues that required fixes after initial implementation.

### Fix 1 — Turnstile hard-block in dev/staging (CRITICAL)

`verifyTurnstile` returned `false` when `TURNSTILE_SECRET_KEY` was absent, causing the action to return `invalidTurnstile`. The client hides the widget when the site key is absent, so there is no token to send — the forgot-password flow was completely broken in environments without Turnstile configured.

**Fix:** Return `true` (bypass) when `TURNSTILE_SECRET_KEY` is not set. Both sides now agree: no key = disabled.

```ts
// Before
if (!serverEnv.TURNSTILE_SECRET_KEY) return false;

// After — no key means Turnstile is intentionally disabled
if (!serverEnv.TURNSTILE_SECRET_KEY) return true;
if (!token) return false;
```

### Fix 2 — Callback route used request `origin` instead of `APP_URL` (HIGH)

`new URL(request.url).origin` was used as the redirect base. A misconfigured reverse proxy could forward an attacker-supplied `Host:` header, turning the redirect into an open redirect.

**Fix:** Use `serverEnv.APP_URL` (trusted env var) as the redirect base. Also added `logger.warn` when `?code` param is absent (bot scan / email client stripping query params), and included `error.code` in PKCE exchange failure logs.

### Fix 3 — Password validation was client-side only (CRITICAL)

`updateUser({ password })` was called directly from the browser client after client-side JS validation. Anyone with a valid recovery session token could bypass client checks entirely and set a weak password via the SDK.

**Fix:** New server action `reset-password.ts` — validates password with `resetPasswordSchema` (Zod), calls `supabase.auth.getUser()` to confirm the recovery session, then calls `updateUser`. `ResetPasswordForm` calls this server action instead of the browser client directly.

```ts
// New: src/modules/auth/actions/reset-password.ts
export async function resetPassword(_prevState, formData): Promise<ResetPasswordResult> {
  const result = resetPasswordSchema.safeParse({ password, confirmPassword });
  if (!result.success) return { success: false, error: "validationError" };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "resetLinkExpired" };
  const { error } = await supabase.auth.updateUser({ password: result.data.password });
  if (error) return { success: false, error: "resetPasswordFailed" };
  return { success: true };
}
```

### Fix 4 — Other sessions not revoked after password reset (HIGH)

After `updateUser`, the old session (and any other active sessions) remained valid. An attacker with a pre-existing session on another device would stay logged in even after the victim reset their password.

**Fix:** After the server action returns success, call `supabase.auth.signOut({ scope: "global" })` on the browser client to revoke all sessions, then redirect to `/login` (forcing re-auth with the new password).

### Fix 5 — `setPageState("form")` could demote from "expired" (HIGH)

`setPageState("form")` inside `useEffect` had no guard — if `searchParams` changed after the component reached "expired" state, it would flip back to "form" re-exposing the password inputs.

**Fix:** Use functional update with guard: `setPageState((prev) => prev === "loading" ? "form" : prev)`.

### Fix 6 — `sendPasswordReset` silently swallowed Supabase errors (HIGH)

`supabase.auth.resetPasswordForEmail` return value was not captured. Failures were invisible in logs.

**Fix:** Destructure `{ error }` and log `error.message`/`error.status`.

### Fix 7 — Turnstile not reset after failed ForgotPasswordForm submission (MEDIUM)

The token is consumed on each server-side verification. A failed submission left a stale token, causing every retry to fail with `invalidTurnstile` until the user manually refreshed.

**Fix:** Add `useEffect` watching `state` to call `turnstileRef.current?.reset()` on error.

### Fix 8 — File naming convention + validator completeness (MEDIUM / Refactor)

- Renamed `sendPasswordReset.ts` → `send-password-reset.ts` (kebab-case convention per CLAUDE.md)
- Added `resetPasswordSchema` to `password-reset.ts` (password rules in one place for server + future tests)
- Added `.max(254)` to email field in `forgotPasswordSchema` (RFC 5321 max)
- Added `ResetPasswordResult` type to `auth/types.ts`
- Log only `error.message`/`error.status` in `send-forgot-password-email.ts` (not full object — PII risk)

---

## Out of Scope

- Styling — layout and visual design applied later per Figma reference
- Tests — no test infrastructure established in this module yet
- Client-side inline field validation on the forgot-password email field — deferred
- "Resend link" button on the confirmation page — deferred
