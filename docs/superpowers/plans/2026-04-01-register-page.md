# Register Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the register page at `/[locale]/(auth)/register` with email verification flow — Zod validation, Turnstile bot protection, Supabase Auth signup, DB transaction, and a post-registration "check your email" screen using `useActionState`.

**Architecture:** A Client Component (`RegisterForm`) owns the form state via `useActionState(registerUser, null)`. The server action `registerUser` runs all mutations server-side: verify Turnstile → `supabase.auth.signUp()` → Drizzle transaction inserting `users` + `userRoles(guest)`. If the DB insert fails, a compensating delete removes the orphaned auth user. The page component is a thin Server Component that just renders `RegisterForm`.

**Tech Stack:** Next.js 16 App Router, React 19 `useActionState`, Supabase Auth, Drizzle ORM, Zod v4, Cloudflare Turnstile (`@marsidev/react-turnstile`), next-intl

---

## File Map

| File                                                   | Action  | Responsibility                                     |
| ------------------------------------------------------ | ------- | -------------------------------------------------- |
| `src/modules/auth/validators/register.ts`              | ✅ Done | Zod schema + `RegisterInput` type                  |
| `src/modules/auth/types.ts`                            | Create  | `RegisterResult` union type                        |
| `messages/en.json`                                     | Modify  | Add register i18n keys                             |
| `messages/th.json`                                     | Modify  | Add register i18n keys                             |
| `src/modules/auth/actions/register-user.ts`            | Create  | Server action: Turnstile → signUp → DB transaction |
| `src/modules/auth/components/RegisterConfirmation.tsx` | Create  | "Check your email" screen                          |
| `src/modules/auth/components/RegisterForm.tsx`         | Create  | Form UI + `useActionState` wiring                  |
| `src/modules/auth/index.ts`                            | Modify  | Export public API                                  |
| `app/[locale]/(auth)/register/page.tsx`                | Modify  | Replace placeholder with `RegisterForm`            |

---

## Task 1: Install Turnstile package

**Files:**

- Modify: `package.json` (via pnpm)

- [ ] **Step 1: Install the package**

```bash
pnpm add @marsidev/react-turnstile
```

- [ ] **Step 2: Verify it's in package.json dependencies**

```bash
grep "react-turnstile" package.json
```

Expected output: `"@marsidev/react-turnstile": "^..."`

- [ ] **Step 3: Commit**

```bash
git add package.json pnpm-lock.yaml
git commit -m "chore: add react-turnstile package"
```

---

## Task 2: Add RegisterResult type

**Files:**

- Modify: `src/modules/auth/types.ts`

**Why:** `useActionState` needs to know what shape the server action returns. We define it once here and import it everywhere.

- [ ] **Step 1: Write the type**

Open `src/modules/auth/types.ts` and write:

```ts
// Returned by registerUser server action — consumed by useActionState
export type RegisterResult =
  | { success: true; email: string }
  | { success: false; error: "duplicate_email" | "invalid_turnstile" | "server_error" };
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -30
```

Expected: no errors related to `types.ts`

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/types.ts
git commit -m "feat: add auth module RegisterResult type"
```

---

## Task 3: Add i18n translation keys

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

**Why:** All user-visible strings must go through next-intl — no hardcoded strings in components.

- [ ] **Step 1: Add keys to en.json**

In `messages/en.json`, inside the `"auth"` object, add:

```json
"fullName": "Full name",
"confirmPassword": "Confirm password",
"phone": "Phone number",
"submit": "Create account",
"submitting": "Creating account...",
"validation": {
  "fullNameMin": "Full name must be at least 2 characters",
  "fullNameMax": "Full name must be less than 100 characters",
  "emailInvalid": "Invalid email address",
  "passwordMin": "Password must be at least 8 characters",
  "passwordUppercase": "Password must contain at least one uppercase letter",
  "passwordNumber": "Password must contain at least one number",
  "passwordSpecial": "Password must contain at least one special character",
  "passwordMismatch": "Passwords do not match"
},
"errors": {
  "duplicateEmail": "An account with this email already exists",
  "invalidTurnstile": "Security check failed. Please try again.",
  "serverError": "Something went wrong. Please try again."
},
"confirmation": {
  "title": "Check your email",
  "message": "We sent a verification link to {email}. Click the link to activate your account.",
  "spam": "Can't find it? Check your spam folder."
}
```

- [ ] **Step 2: Add keys to th.json**

In `messages/th.json`, inside the `"auth"` object, add:

```json
"fullName": "ชื่อ-นามสกุล",
"confirmPassword": "ยืนยันรหัสผ่าน",
"phone": "หมายเลขโทรศัพท์",
"submit": "สร้างบัญชี",
"submitting": "กำลังสร้างบัญชี...",
"validation": {
  "fullNameMin": "ชื่อต้องมีอย่างน้อย 2 ตัวอักษร",
  "fullNameMax": "ชื่อต้องไม่เกิน 100 ตัวอักษร",
  "emailInvalid": "รูปแบบอีเมลไม่ถูกต้อง",
  "passwordMin": "รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร",
  "passwordUppercase": "รหัสผ่านต้องมีตัวพิมพ์ใหญ่อย่างน้อย 1 ตัว",
  "passwordNumber": "รหัสผ่านต้องมีตัวเลขอย่างน้อย 1 ตัว",
  "passwordSpecial": "รหัสผ่านต้องมีอักขระพิเศษอย่างน้อย 1 ตัว",
  "passwordMismatch": "รหัสผ่านไม่ตรงกัน"
},
"errors": {
  "duplicateEmail": "มีบัญชีที่ใช้อีเมลนี้อยู่แล้ว",
  "invalidTurnstile": "การตรวจสอบความปลอดภัยล้มเหลว กรุณาลองใหม่",
  "serverError": "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง"
},
"confirmation": {
  "title": "ตรวจสอบอีเมลของคุณ",
  "message": "เราส่งลิงก์ยืนยันไปที่ {email} แล้ว กรุณาคลิกลิงก์เพื่อเปิดใช้งานบัญชี",
  "spam": "ไม่เจอ? ลองตรวจสอบโฟลเดอร์สแปมของคุณ"
}
```

- [ ] **Step 3: Commit**

```bash
git add messages/en.json messages/th.json
git commit -m "feat: add register i18n keys"
```

---

## Task 4: Create the server action

**Files:**

- Create: `src/modules/auth/actions/register-user.ts`

**Why:** Server actions run on the server only — safe to use secrets, DB, Supabase admin. `useActionState` calls this automatically on form submit.

**Important:** When used with `useActionState`, the function signature must be `(prevState, formData)` — React passes the previous result as the first argument.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/actions/register-user.ts`:

```ts
"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { createAdminClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users, userRoles } from "@/shared/db/schema/user";
import { serverEnv } from "@/config/env.server";
import { logger } from "@/shared/lib/logger";
import { registerSchema } from "../validators/register";
import type { RegisterResult } from "../types";

async function verifyTurnstile(token: string): Promise<boolean> {
  // No secret key in dev environment — skip verification
  if (!serverEnv.TURNSTILE_SECRET_KEY) return true;

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      secret: serverEnv.TURNSTILE_SECRET_KEY,
      response: token,
    }),
  });
  const data = (await res.json()) as { success: boolean };
  return data.success;
}

export async function registerUser(
  _prevState: RegisterResult | null,
  formData: FormData
): Promise<RegisterResult> {
  // 1. Validate input
  const raw = {
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  };

  const result = registerSchema.safeParse(raw);
  if (!result.success) {
    return { success: false, error: "server_error" };
  }
  const input = result.data;

  // 2. Verify Turnstile token
  const turnstileToken = formData.get("cf-turnstile-response");
  if (typeof turnstileToken !== "string" || !turnstileToken) {
    return { success: false, error: "invalid_turnstile" };
  }
  const turnstileOk = await verifyTurnstile(turnstileToken);
  if (!turnstileOk) {
    return { success: false, error: "invalid_turnstile" };
  }

  // 3. Create Supabase auth user
  const supabase = await createClient();
  const { data: authData, error: signUpError } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { full_name: input.fullName } },
  });

  if (signUpError) {
    if (signUpError.code === "user_already_exists") {
      return { success: false, error: "duplicate_email" };
    }
    logger.error({ error: signUpError }, "Supabase signUp failed");
    return { success: false, error: "server_error" };
  }

  if (!authData.user) {
    return { success: false, error: "server_error" };
  }

  const userId = authData.user.id;

  // 4. Insert users + userRoles in a single transaction
  try {
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        email: input.email,
        fullName: input.fullName,
      });
      await tx.insert(userRoles).values({
        userId,
        role: "guest",
      });
    });
  } catch (err) {
    // Compensating action — remove orphaned auth user
    const adminClient = await createAdminClient();
    await adminClient.auth.admin.deleteUser(userId);
    logger.error({ error: err, userId }, "DB insert failed after signUp — auth user deleted");
    return { success: false, error: "server_error" };
  }

  logger.info({ userId, email: input.email }, "User registered");
  return { success: true, email: input.email };
}
```

- [ ] **Step 2: Check if createAdminClient exists in server.ts**

Open `src/shared/lib/supabase/server.ts` and check if `createAdminClient` is exported. If it doesn't exist, you'll need to add it — an admin client uses `SUPABASE_SERVICE_ROLE_KEY` instead of the anon key, which allows `auth.admin.deleteUser()`.

If it doesn't exist, add to `src/shared/lib/supabase/server.ts`:

```ts
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/config/env.server";
import { clientEnv } from "@/config/env.client";

export async function createAdminClient() {
  return createSupabaseClient(
    clientEnv.NEXT_PUBLIC_SUPABASE_URL,
    serverEnv.SUPABASE_SERVICE_ROLE_KEY
  );
}
```

- [ ] **Step 3: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -40
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/auth/actions/register-user.ts src/shared/lib/supabase/server.ts
git commit -m "feat: add register server action with Turnstile and DB transaction"
```

---

## Task 5: Create RegisterConfirmation component

**Files:**

- Create: `src/modules/auth/components/RegisterConfirmation.tsx`

**Why:** Separating the confirmation screen makes `RegisterForm` easier to read — it just swaps between two components based on `state.success`.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/components/RegisterConfirmation.tsx`:

```tsx
import { useTranslations } from "next-intl";

type Props = {
  email: string;
};

export default function RegisterConfirmation({ email }: Props) {
  const t = useTranslations("auth");

  return (
    <div>
      <h2>{t("confirmation.title")}</h2>
      <p>{t("confirmation.message", { email })}</p>
      <p>{t("confirmation.spam")}</p>
    </div>
  );
}
```

> **Note:** Layout and styling will be applied later based on Figma reference.

- [ ] **Step 2: Commit**

```bash
git add src/modules/auth/components/RegisterConfirmation.tsx
git commit -m "feat: add register confirmation component"
```

---

## Task 6: Create RegisterForm component

**Files:**

- Create: `src/modules/auth/components/RegisterForm.tsx`

**Why:** This is the main client component — it owns the form state via `useActionState` and renders either the form or the confirmation screen.

- [ ] **Step 1: Create the file**

Create `src/modules/auth/components/RegisterForm.tsx`:

```tsx
"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Turnstile } from "@marsidev/react-turnstile";
import { clientEnv } from "@/config/env.client";
import { registerUser } from "../actions/register-user";
import RegisterConfirmation from "./RegisterConfirmation";
import type { RegisterResult } from "../types";

// Separate component so useFormStatus() can read the parent <form> state
function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");
  return (
    <button type="submit" disabled={pending}>
      {pending ? t("submitting") : t("createAccount")}
    </button>
  );
}

export default function RegisterForm() {
  const t = useTranslations("auth");
  const [state, action] = useActionState<RegisterResult | null, FormData>(registerUser, null);

  // Show confirmation screen after successful registration
  if (state?.success) {
    return <RegisterConfirmation email={state.email} />;
  }

  return (
    <form action={action}>
      {/* Full Name */}
      <label htmlFor="fullName">{t("fullName")}</label>
      <input id="fullName" name="fullName" type="text" required />

      {/* Email */}
      <label htmlFor="email">{t("email")}</label>
      <input id="email" name="email" type="email" required />

      {/* Password */}
      <label htmlFor="password">{t("password")}</label>
      <input id="password" name="password" type="password" required />

      {/* Confirm Password */}
      <label htmlFor="confirmPassword">{t("confirmPassword")}</label>
      <input id="confirmPassword" name="confirmPassword" type="password" required />

      {/* Turnstile widget — submits cf-turnstile-response automatically */}
      {clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
        <Turnstile siteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY} />
      )}

      {/* Server-side error */}
      {state?.success === false && <p role="alert">{t(`errors.${state.error}`)}</p>}

      <SubmitButton />
    </form>
  );
}
```

> **Note:** Layout and styling will be applied later based on Figma reference. This file provides the functional structure only.

- [ ] **Step 2: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -40
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/components/RegisterForm.tsx
git commit -m "feat: add register form component with useActionState"
```

---

## Task 7: Wire up page + export public API

**Files:**

- Modify: `app/[locale]/(auth)/register/page.tsx`
- Modify: `src/modules/auth/index.ts`

- [ ] **Step 1: Update page.tsx**

Replace `app/[locale]/(auth)/register/page.tsx` entirely with:

```tsx
import type { Metadata } from "next";
import { RegisterForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Create Account — RoomDee",
};

export default function RegisterPage() {
  return <RegisterForm />;
}
```

- [ ] **Step 2: Update index.ts**

Open `src/modules/auth/index.ts` and write the public exports:

```ts
// Public API for auth module — other modules import from here only
export { default as RegisterForm } from "./components/RegisterForm";
```

- [ ] **Step 3: Run build to verify everything compiles**

```bash
pnpm build
```

Expected: build passes with no type errors.

- [ ] **Step 4: Commit**

```bash
git add app/[locale]/\(auth\)/register/page.tsx src/modules/auth/index.ts
git commit -m "feat: wire up register page"
```

---

## Commit Summary

| #   | Commit message                                                       | What it does                                   |
| --- | -------------------------------------------------------------------- | ---------------------------------------------- |
| ✅  | `feat: add register validation schema`                               | Zod schema + RegisterInput type                |
| ✅  | `chore: add react-turnstile package`                                 | Turnstile widget dependency                    |
| ✅  | `feat: add auth module RegisterResult type`                          | TypeScript return type for server action       |
| ✅  | `feat: add register i18n keys`                                       | Thai + English strings                         |
| ✅  | `feat: add register server action with Turnstile and DB transaction` | Core backend logic                             |
| ✅  | `feat: add register confirmation component`                          | "Check your email" UI                          |
| ✅  | `feat: add register form component with useActionState`              | Form UI + React 19 state                       |
| ✅  | `feat: wire up register page`                                        | Connect everything together                    |
| 8   | `fix(security): allow Turnstile bypass in dev, block in prod`        | CRITICAL — fix broken dev registration         |
| 9   | `fix(security): prevent account enumeration on duplicate email`      | HIGH — silent success on duplicate             |
| 10  | `fix(security): guard rollback against zombie auth users`            | HIGH — wrap deleteUser in try/catch            |
| 11  | `fix(security): bind Turnstile token to client IP`                   | HIGH — add remoteip to siteverify              |
| 12  | `fix(security): fix spoofable IP in rate limiter and proxy`          | CRITICAL — use x-vercel-forwarded-for          |
| 13  | `fix(security): add password max length to prevent bcrypt DoS`       | MEDIUM — add .max(128) to registerSchema       |
| 14  | `fix(security): return validationError on Zod failure`               | MEDIUM — distinct error for bad input          |
| 15  | `fix(security): validate Turnstile token hostname`                   | MEDIUM — bind token to expected hostname       |
| 16  | `fix: reset Turnstile widget on token expiry`                        | LOW — prevent stale token causing error 300030 |

---

## Security Hardening Tasks

> Security review date: 2026-04-03. All tasks below must be completed before production launch.

---

## Task 8: Fix Turnstile dev bypass [CRITICAL]

**Files:**

- Modify: `src/modules/auth/actions/register-user.ts`

**Why:** `verifyTurnstile` currently returns `false` when `TURNSTILE_SECRET_KEY` is absent, making registration completely unusable in dev environments. It should return `true` when the key is absent (dev bypass) and only block when the key is present but the token fails verification.

- [ ] **Step 1: Fix `verifyTurnstile` function**

In `src/modules/auth/actions/register-user.ts`, change:

```ts
// Before — wrong: blocks all requests when key is missing
if (!serverEnv.TURNSTILE_SECRET_KEY || !token) {
  return false;
}
```

To:

```ts
// After — correct: bypass in dev, block in prod
if (!serverEnv.TURNSTILE_SECRET_KEY) return true; // dev: no key = skip verification
if (!token) return false; // key present but token missing = block
```

- [ ] **Step 2: Verify with pnpm build**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/actions/register-user.ts
git commit -m "fix(security): allow Turnstile bypass in dev, block in prod"
```

---

## Task 9: Fix account enumeration via duplicateEmail [HIGH]

**Files:**

- Modify: `src/modules/auth/actions/register-user.ts`
- Modify: `src/modules/auth/types.ts`
- Modify: `messages/en.json`
- Modify: `messages/th.json`

**Why:** Returning `duplicateEmail` tells an attacker exactly which email addresses have accounts (OWASP A07 — account enumeration). The industry-standard fix is the "silent success" pattern: always return `success: true` and show the confirmation screen. Supabase will send a notification email to the existing account owner instead.

- [ ] **Step 1: Update action — return success on duplicate**

In `src/modules/auth/actions/register-user.ts`, change:

```ts
// Before — leaks account existence
if (signUpError.code === "user_already_exists") {
  return { success: false, error: "duplicateEmail" };
}
```

To:

```ts
// After — silent success: client cannot distinguish duplicate from genuine signup
if (signUpError.code === "user_already_exists") {
  logger.info({ email: input.email }, "Register attempt on existing account");
  return { success: true, email: input.email };
}
```

- [ ] **Step 2: Remove `duplicateEmail` from RegisterResult type**

In `src/modules/auth/types.ts`, change:

```ts
// Before
| { success: false; error: "duplicateEmail" | "invalidTurnstile" | "serverError" }

// After
| { success: false; error: "invalidTurnstile" | "serverError" }
```

- [ ] **Step 3: Remove unused `duplicateEmail` i18n key**

In `messages/en.json` and `messages/th.json`, remove the `"duplicateEmail": "..."` line from the `auth.errors` object.

- [ ] **Step 4: Verify build**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/actions/register-user.ts src/modules/auth/types.ts messages/en.json messages/th.json
git commit -m "fix(security): prevent account enumeration on duplicate email"
```

---

## Task 10: Guard rollback against zombie auth users [HIGH]

**Files:**

- Modify: `src/modules/auth/actions/register-user.ts`

**Why:** The current `catch` block calls `createAdminClient()` and `deleteUser()` without error handling. If the rollback itself fails (network error, Supabase outage), the exception is silently swallowed and a zombie user is left in `supabase.auth.users` with no corresponding row in `public.users`. That user can authenticate but the application will error on every request that joins the `users` table.

- [ ] **Step 1: Wrap the rollback in its own try/catch**

In `src/modules/auth/actions/register-user.ts`, change the `catch` block:

```ts
// Before — rollback failure is swallowed silently
} catch (error) {
  logger.error({ error, userId }, "Database transaction failed, rolling back Supabase user");
  const adminAuthClient = await createAdminClient();
  await adminAuthClient.auth.admin.deleteUser(userId);
  return { success: false, error: "serverError" };
}
```

To:

```ts
// After — rollback has its own error handling
} catch (txError) {
  logger.error({ error: txError, userId }, "Database transaction failed — attempting rollback");
  try {
    const adminAuthClient = await createAdminClient();
    await adminAuthClient.auth.admin.deleteUser(userId);
    logger.info({ userId }, "Rollback successful — orphaned auth user deleted");
  } catch (rollbackError) {
    // ALERT: zombie user created — requires manual cleanup in Supabase dashboard
    logger.error({ error: rollbackError, userId }, "CRITICAL: Rollback failed — zombie auth user exists, manual cleanup required");
  }
  return { success: false, error: "serverError" };
}
```

- [ ] **Step 2: Verify build**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/actions/register-user.ts
git commit -m "fix(security): guard rollback against zombie auth users"
```

---

## Task 11: Bind Turnstile token to client IP [HIGH]

**Files:**

- Modify: `src/modules/auth/actions/register-user.ts`

**Why:** The Cloudflare siteverify API accepts an optional `remoteip` field. When provided, Cloudflare validates that the token was generated by a request from the same IP address, preventing token replay from a different machine. Without it, a valid token obtained from one machine can be submitted from any other machine.

- [ ] **Step 1: Update `verifyTurnstile` to accept an IP parameter**

In `src/modules/auth/actions/register-user.ts`:

```ts
import { headers } from "next/headers";

async function verifyTurnstile(token: string, ip: string | null): Promise<boolean> {
  if (!serverEnv.TURNSTILE_SECRET_KEY) return true;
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
  });
  const data = (await res.json()) as { success: boolean };
  return data.success === true;
}
```

- [ ] **Step 2: Extract IP and pass it into `verifyTurnstile` inside `registerUser`**

```ts
export async function registerUser(...) {
  // ... after Zod validation ...
  const headersList = await headers();
  const ip =
    headersList.get("x-vercel-forwarded-for") ??
    headersList.get("x-forwarded-for")?.split(",")[0].trim() ??
    null;

  const isHuman = await verifyTurnstile(turnstileToken, ip);
  // ...
}
```

- [ ] **Step 3: Verify build**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/auth/actions/register-user.ts
git commit -m "fix(security): bind Turnstile token to client IP"
```

---

## Task 12: Fix spoofable IP in rate limiter and proxy [CRITICAL]

**Files:**

- Modify: `src/shared/middleware/rate-limit.ts`
- Modify: `proxy.ts` (if IP is extracted directly here)

**Why:** `x-forwarded-for` is a client-controlled header — an attacker can set it to any value, bypassing the 5 req/min rate limit entirely. On Vercel, `x-vercel-forwarded-for` is injected by the Vercel edge and cannot be spoofed by the client. This fix is already documented as a known gap in `security-guidelines.md`.

- [ ] **Step 1: Update IP extraction in `rate-limit.ts`**

Find the line that reads `x-forwarded-for` and replace it:

```ts
// Before — client can spoof this
const ip = request.headers.get("x-forwarded-for") ?? "anonymous";

// After — Vercel-injected, not spoofable
const ip =
  request.headers.get("x-vercel-forwarded-for") ??
  request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
  "anonymous";
```

- [ ] **Step 2: Check `proxy.ts` for any direct IP reads — apply same fix if found**

- [ ] **Step 3: Verify build**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 4: Commit**

```bash
git add src/shared/middleware/rate-limit.ts proxy.ts
git commit -m "fix(security): fix spoofable IP in rate limiter and proxy"
```

---

## Task 13: Add password max length to prevent bcrypt DoS [MEDIUM]

**Files:**

- Modify: `src/modules/auth/validators/register.ts`

**Why:** bcrypt computation time scales with input length. Without a maximum, an attacker can submit a 1 MB password string causing a significant CPU spike. bcrypt commonly truncates at 72 bytes internally, but Zod should reject oversized inputs before reaching the auth layer. This cap is explicitly called for in the project's own security guidelines.

- [ ] **Step 1: Add `.max(128)` to the password field**

In `src/modules/auth/validators/register.ts`, change:

```ts
// Before
password: z.string().min(8, { message: "Password must be at least 8 characters" });
// ...regex rules...
```

To:

```ts
// After
password: z.string()
  .min(8, { message: "Password must be at least 8 characters" })
  .max(128, { message: "Password must be less than 128 characters" });
// ...regex rules...
```

- [ ] **Step 2: Verify build**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/validators/register.ts
git commit -m "fix(security): add password max length to prevent bcrypt DoS"
```

---

## Task 14: Return validationError on Zod failure [MEDIUM]

**Files:**

- Modify: `src/modules/auth/actions/register-user.ts`
- Modify: `src/modules/auth/types.ts`
- Modify: `messages/en.json`
- Modify: `messages/th.json`

**Why:** Currently Zod validation failure returns `serverError`, which implies a server problem rather than a user input error. This is misleading in logs and for users who bypass client-side validation (curl, modified DOM). A distinct `validationError` code allows better error tracking and clearer user feedback.

- [ ] **Step 1: Add `validationError` to RegisterResult type**

In `src/modules/auth/types.ts`, change:

```ts
// Before
| { success: false; error: "invalidTurnstile" | "serverError" }

// After
| { success: false; error: "invalidTurnstile" | "serverError" | "validationError" }
```

- [ ] **Step 2: Return `validationError` on Zod failure in the action**

In `src/modules/auth/actions/register-user.ts`, change:

```ts
// Before
if (!result.success) {
  return { success: false, error: "serverError" };
}

// After
if (!result.success) {
  return { success: false, error: "validationError" };
}
```

- [ ] **Step 3: Add i18n key for validationError**

In `messages/en.json`, add to `auth.errors`:

```json
"validationError": "Please check your input and try again."
```

In `messages/th.json`, add to `auth.errors`:

```json
"validationError": "กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง"
```

- [ ] **Step 4: Verify build**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/actions/register-user.ts src/modules/auth/types.ts messages/en.json messages/th.json
git commit -m "fix(security): return validationError on Zod failure"
```

---

## Task 15: Validate Turnstile token hostname [MEDIUM]

**Files:**

- Modify: `src/modules/auth/actions/register-user.ts`
- Modify: `src/config/env.server.ts`

**Why:** Cloudflare's siteverify response includes a `hostname` field. Without checking it, a valid Turnstile token generated on a different domain could theoretically be replayed against this endpoint. Validating hostname ensures the token was issued for this specific site.

- [ ] **Step 1: Add `EXPECTED_HOSTNAME` to env.server.ts**

In `src/config/env.server.ts`, add to the schema:

```ts
EXPECTED_HOSTNAME: z.string().min(1).optional(), // e.g. "roomdee.com" in prod, "localhost" in dev
```

And expose it in the `serverEnv` export:

```ts
EXPECTED_HOSTNAME: parsed.EXPECTED_HOSTNAME,
```

- [ ] **Step 2: Add to .env.local**

```
EXPECTED_HOSTNAME=localhost
```

- [ ] **Step 3: Update `verifyTurnstile` to validate hostname**

In `src/modules/auth/actions/register-user.ts`, change the response type and add hostname check:

```ts
const data = (await res.json()) as { success: boolean; hostname: string };

// If EXPECTED_HOSTNAME is set, validate it matches
if (serverEnv.EXPECTED_HOSTNAME && data.hostname !== serverEnv.EXPECTED_HOSTNAME) {
  return false;
}

return data.success === true;
```

- [ ] **Step 4: Verify build**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/actions/register-user.ts src/config/env.server.ts
git commit -m "fix(security): validate Turnstile token hostname"
```

> **Before production launch:** Move `EXPECTED_HOSTNAME` from optional to required in `env.server.ts` — remove `.optional()` and set `EXPECTED_HOSTNAME=roomdee.com` in Vercel environment variables. This prevents the validation from being silently skipped if the variable is accidentally missing in production.

---

## Task 16: Reset Turnstile widget on token expiry [LOW]

**Files:**

- Modify: `src/modules/auth/components/RegisterForm.tsx`

**Why:** Cloudflare Turnstile tokens expire after ~2 minutes. Without an `onExpire` handler the widget shows error `300030` in the browser console and the stale token causes `invalidTurnstile` on the next submission. Adding a `ref` and calling `.reset()` on expiry ensures the widget always has a fresh token.

**Root cause:** Confirmed via browser console error `300030` when register page was left open >2 minutes. Resolved by clearing cookies and restarting dev server — indicating stale widget state.

- [ ] **Step 1: Add `useRef` import and Turnstile ref**

In `src/modules/auth/components/RegisterForm.tsx`, update the imports and add a ref:

```tsx
"use client";

import { useRef } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { clientEnv } from "@/config/env.client";
import { registerUser } from "../actions/register-user";
import RegisterConfirmation from "./RegisterConfirmation";
import type { RegisterResult } from "../types";
```

Inside `RegisterForm`, add the ref before the `useActionState` call:

```tsx
export default function RegisterForm() {
  const t = useTranslations("auth");
  const turnstileRef = useRef<TurnstileInstance>(null);
  const [state, action] = useActionState<RegisterResult | null, FormData>(registerUser, null);
  // ...
}
```

- [ ] **Step 2: Add `ref` and `onExpire` to the Turnstile widget**

Find the Turnstile widget in the JSX and update it:

```tsx
{
  /* Before */
}
{
  clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
    <Turnstile siteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY} />
  );
}

{
  /* After */
}
{
  clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
    <Turnstile
      ref={turnstileRef}
      siteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
      onExpire={() => turnstileRef.current?.reset()}
    />
  );
}
```

- [ ] **Step 3: Verify no TypeScript errors**

```bash
pnpm build 2>&1 | head -30
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/auth/components/RegisterForm.tsx
git commit -m "fix: reset Turnstile widget on token expiry"
```
