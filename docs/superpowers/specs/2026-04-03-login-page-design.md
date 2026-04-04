# Login Page Design

**Date:** 2026-04-03
**Branch:** feat/login (to branch from feat/register or main)
**Scope:** `/[locale]/(auth)/login` — email/password login + Google OAuth

---

## Overview

Build the login page at `/[locale]/(auth)/login`. Replace the existing placeholder with a full implementation. Mirrors the register pattern for consistency: server action for email/password, client-side browser client for Google OAuth.

---

## Architecture Decision

**Email/password login:** Server action (`loginUser`) — same pattern as `registerUser`. Handles Zod validation, Turnstile verification, and `signInWithPassword` in one round trip. Server client sets session cookie automatically.

**Google OAuth:** Must be client-side (browser redirect). Lives in a separate `OAuthButtons` component designed for future provider expansion.

**Rationale:** Consistent with register, simpler error handling, single round trip, no DB writes needed for login so server action overhead is minimal.

---

## File Structure

### New files

```
src/modules/auth/
├── actions/
│   └── login-user.ts           # Server action: validate + Turnstile + signInWithPassword + redirect
├── components/
│   ├── LoginForm.tsx            # "use client" — useActionState, email/password form
│   ├── OAuthButton.tsx          # "use client" — single OAuth provider button (reusable)
│   └── OAuthButtons.tsx         # "use client" — renders list from OAUTH_PROVIDERS config
├── validators/
│   └── login.ts                 # Zod schema: email + password
```

### Modified files

```
src/modules/auth/
├── types.ts                     # Add LoginResult type
└── index.ts                     # Export LoginForm

app/[locale]/(auth)/login/
└── page.tsx                     # Replace placeholder

messages/
├── en.json                      # Add login-specific i18n keys
└── th.json                      # Add login-specific i18n keys
```

---

## Server Action: `login-user.ts`

**Flow:**

```
FormData
  → 1. Zod validate (email + password)       → serverError if fail
  → 2. verifyTurnstile(token)                → invalidTurnstile if fail
  → 3. supabase.auth.signInWithPassword()
       ├─ "invalid_credentials"              → return { error: "invalidCredentials" }
       └─ other error                        → log + return { error: "serverError" }
  → 4. success → redirect(nextPath || "/")
```

**`?next=` handling:**

- `LoginForm` reads `useSearchParams()` → renders `<input type="hidden" name="next" />`
- Action reads `formData.get("next")` → validates with `isSafeNext()` before redirecting
- `redirect()` imported from `@/shared/lib/i18n/routing` (locale-aware)

**`isSafeNext` validation:**

```ts
function isSafeNext(next: string | null): next is string {
  return !!next && next.startsWith("/") && !next.includes("//");
}
```

Prevents open redirect attacks. Consistent with callback page's `isValidNext()`.

**`verifyTurnstile`:** Copy from `register-user.ts`. Returns `false` if `TURNSTILE_SECRET_KEY` is absent (safe by default in dev).

---

## Types

Add to `src/modules/auth/types.ts`:

```ts
export type LoginResult = {
  success: false;
  error: "invalidCredentials" | "invalidTurnstile" | "serverError";
};
```

No `success: true` variant — action calls `redirect()` on success, never returns to client.

---

## Components

### `LoginForm.tsx`

- `"use client"`
- `useActionState<LoginResult | null, FormData>(loginUser, null)`
- `useSearchParams()` → hidden `next` input
- Fields: email, password
- Turnstile widget (`@marsidev/react-turnstile`)
- Error display: `t(`errors.${state.error}`)` (role="alert")
- `SubmitButton` child component using `useFormStatus` for pending state
- Divider "or continue with"
- `<OAuthButtons next={next} />`
- Link to `/register` using `t("noAccount")`

### `OAuthButton.tsx`

- `"use client"`
- Props: `{ provider: Provider, labelKey: string, next?: string }`
- `onClick`: calls `createClient().signInWithOAuth()` with `redirectTo` pointing to `/[locale]/callback?next=...`
- `redirectTo` encodes `next` with `encodeURIComponent`

### `OAuthButtons.tsx`

- `"use client"`
- Props: `{ next?: string }`
- Defines `OAUTH_PROVIDERS` config array (extensible):
  ```ts
  const OAUTH_PROVIDERS = [
    { provider: "google", labelKey: "googleLogin" },
    // { provider: "facebook", labelKey: "facebookLogin" },
    // { provider: "line",     labelKey: "lineLogin" },
  ] as const;
  ```
- Loops providers → renders `<OAuthButton>` per entry
- Adding a new OAuth provider in the future = add one object to the array

---

## Validators: `login.ts`

```ts
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
```

Password is not complexity-checked — Supabase returns `invalid_credentials` on failure. Revealing complexity hints at login would be a security anti-pattern.

---

## i18n Keys

### Keys to add (`en.json` / `th.json`):

| Key                              | EN                              | TH                              |
| -------------------------------- | ------------------------------- | ------------------------------- |
| `auth.loginButton`               | `"Log in"`                      | `"เข้าสู่ระบบ"`                 |
| `auth.loggingIn`                 | `"Logging in..."`               | `"กำลังเข้าสู่ระบบ..."`         |
| `auth.orContinueWith`            | `"Or continue with"`            | `"หรือเข้าสู่ระบบด้วย"`         |
| `auth.errors.invalidCredentials` | `"Incorrect email or password"` | `"อีเมลหรือรหัสผ่านไม่ถูกต้อง"` |

### Keys already present (no changes needed):

`email`, `password`, `forgotPassword`, `googleLogin`, `noAccount`, `loginTitle`, `errors.invalidTurnstile`, `errors.serverError`

---

## Security

| Concern                    | Mitigation                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------- |
| Open redirect via `?next=` | `isSafeNext()` — must start with `/`, no `//`                                                       |
| Brute force                | Rate limiting in `proxy.ts` — 5 req/min for auth routes (already enforced)                          |
| Bot attacks                | Cloudflare Turnstile — verified server-side with secret key                                         |
| Credential exposure        | Generic `invalidCredentials` error — no hint about which field is wrong                             |
| Turnstile in dev           | Returns `invalidTurnstile` if `TURNSTILE_SECRET_KEY` absent — safe by default                       |
| OAuth redirect             | `redirectTo` encodes `next` with `encodeURIComponent`; callback page validates with `isValidNext()` |

---

## Out of Scope

- Forgot password page — separate ticket
- Remember me / session expiry configuration
- Client-side inline field validation — deferred (same decision as register)
- Additional OAuth providers (Facebook, LINE, Apple) — config-ready, implement when needed

---

## Acceptance Criteria

- [ ] Email/password login calls `signInWithPassword()` and creates a valid session cookie
- [ ] Google OAuth button triggers OAuth flow redirecting to `/[locale]/(auth)/callback`
- [ ] Turnstile widget renders; form blocked if token missing or invalid
- [ ] `invalidCredentials` error shown inline on wrong email/password
- [ ] `?next=` param used for post-login redirect; falls back to `/`
- [ ] Authenticated users visiting `/login` are redirected away (proxy middleware — verify works)
- [ ] `pnpm build` passes with no TypeScript errors
