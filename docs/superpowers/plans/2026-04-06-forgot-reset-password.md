# Forgot Password + Reset Password Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `/forgot-password` (email form + Turnstile → send reset email) and `/reset-password` (detect Supabase `PASSWORD_RECOVERY` event → set new password) as auth flows extending the existing `src/modules/auth` module.

**Architecture:** `ForgotPasswordForm` uses `useActionState` with a server action (`sendForgotPasswordEmail`) that verifies Turnstile, validates the email with Zod, calls `supabase.auth.resetPasswordForEmail`, and always returns `{ success: true }` to prevent email enumeration — the only surfaced error is `invalidTurnstile`. `ResetPasswordForm` is a pure client component that listens for Supabase's `PASSWORD_RECOVERY` event via `onAuthStateChange`, validates passwords inline, then calls `supabase.auth.updateUser({ password })` directly on the browser client (no server action — the recovery session lives only in the browser). On success, redirects to `/` via `useRouter` from next-intl. Both pages live in `app/[locale]/(auth)/` and inherit the existing centered card layout.

**Tech Stack:** Next.js 16 App Router, React 19 `useActionState` / `useFormStatus`, Supabase Auth (browser client for `updateUser`, server client for `resetPasswordForEmail`), Zod, Cloudflare Turnstile (`@marsidev/react-turnstile`), next-intl

---

## File Map

| File                                                     | Action | Responsibility                                                                               |
| -------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------- |
| `messages/en.json`                                       | Modify | Add i18n keys for both pages                                                                 |
| `messages/th.json`                                       | Modify | Add i18n keys for both pages                                                                 |
| `src/modules/auth/types.ts`                              | Modify | Add `ForgotPasswordResult` type                                                              |
| `src/modules/auth/validators/password-reset.ts`          | Create | Zod schema: email validation for forgot-password                                             |
| `src/config/env.server.ts`                               | Modify | Add required `APP_URL` env var (fixes FIND-001: open redirect via spoofable `origin` header) |
| `src/modules/auth/actions/send-forgot-password-email.ts` | Create | Server action: Turnstile → `resetPasswordForEmail`, always returns success                   |
| `src/modules/auth/components/ForgotPasswordForm.tsx`     | Create | Email form + Turnstile + success confirmation state                                          |
| `src/modules/auth/components/ResetPasswordForm.tsx`      | Create | Listens for `PASSWORD_RECOVERY` event → password form → `updateUser`                         |
| `src/modules/auth/index.ts`                              | Modify | Export both new form components                                                              |
| `app/[locale]/(auth)/forgot-password/page.tsx`           | Create | Route page — imports `ForgotPasswordForm`                                                    |
| `app/[locale]/(auth)/reset-password/page.tsx`            | Create | Route page — imports `ResetPasswordForm`                                                     |

**No changes needed to:**

- `src/shared/middleware/auth.ts` — `forgot-password` already in `isAuthRoute()`; `reset-password` intentionally NOT added (users must be able to follow email links even when currently logged in)
- `src/shared/middleware/rate-limit.ts` — `forgotPassword` rate limit (3 req/5 min) already wired in `getRateLimitKey()`
- `proxy.ts` — no changes needed

---

## ⚠️ Supabase Dashboard: Required Before Testing

Before the reset link works end-to-end, add the redirect URL to Supabase:

1. **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs**
2. Add:
   - `http://localhost:3000/*/reset-password` (development)
   - `https://yourdomain.com/*/reset-password` (production)

Without this, Supabase will reject the `redirectTo` URL and the reset email link will not work.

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

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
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
  const redirectTo = `${serverEnv.APP_URL}/${locale}/reset-password`;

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

**Why:** `updateUser` MUST be called on the browser Supabase client — the `PASSWORD_RECOVERY` session is established in the browser after Supabase auto-exchanges the PKCE code from the URL query param (`?code=xxx`). A server action cannot access this session because it hasn't been written to a cookie yet at the time the page loads. `onAuthStateChange` fires `PASSWORD_RECOVERY` after the code exchange completes; a 5-second timeout guards against expired or invalid links. Password validation is done inline before calling `updateUser`, mapping to the existing `auth.validation.*` i18n keys to give specific per-field feedback. `createClient()` is called once at component level to avoid creating a second instance in `handleSubmit` (CR-002 fix). `SubmitButton` is a separate child component so `useFormStatus()` can read the parent `<form>` transition state — React 19 explicitly supports `useFormStatus` with async client functions passed to `form action`, not just server actions.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/components/ResetPasswordForm.tsx`:

```tsx
"use client";

import { useState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { useRouter, Link } from "@/shared/lib/i18n/routing";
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
  // Single instance — used in both useEffect (onAuthStateChange) and handleSubmit (updateUser)
  const supabase = createClient();
  const [pageState, setPageState] = useState<PageState>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Supabase auto-exchanges the PKCE code in the URL on init, then fires PASSWORD_RECOVERY.
    // onAuthStateChange emits current state to new subscribers — no race condition risk.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setPageState("form");
      }
    });

    // If no PASSWORD_RECOVERY within 5 seconds, the link is expired or was never valid
    const timeout = setTimeout(() => {
      setPageState((prev) => (prev === "loading" ? "expired" : prev));
    }, 5000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, [supabase]);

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
import type { Metadata } from "next";
import { ResetPasswordForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Reset Password — RoomDee",
};

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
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

## Commit Summary

| #   | Commit message                                                                | What it does                                           |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | `feat: add forgot-password and reset-password i18n keys`                      | Thai + English strings for both pages                  |
| 2   | `feat: add ForgotPasswordResult type to auth module`                          | TypeScript return type for server action               |
| 3   | `feat: add forgot-password Zod validator`                                     | Email validation schema                                |
| 4   | `feat: add sendForgotPasswordEmail server action with APP_URL-based redirect` | Env var + server action (fixes FIND-001 open redirect) |
| 5   | `feat: add ForgotPasswordForm component`                                      | Forgot-password form UI + success state                |
| 6   | `feat: add ResetPasswordForm component with PASSWORD_RECOVERY listener`       | Reset-password form UI + loading/expired states        |
| 7   | `feat: add forgot-password and reset-password route pages`                    | Wire everything together                               |

---

## Out of Scope

- Styling — layout and visual design applied later per Figma reference
- Tests — no test infrastructure established in this module yet
- Client-side inline field validation on the forgot-password email field — deferred
- "Resend link" button on the confirmation page — deferred
