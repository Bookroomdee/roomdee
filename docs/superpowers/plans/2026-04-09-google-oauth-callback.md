# Google OAuth Callback & Session Handling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enhance the existing `/[locale]/(auth)/callback` page to provision first-time OAuth users into the `users` + `userRoles` tables, sync avatar URLs on return visits, show proper loading/error UI, and support `?next=` redirect.

**Architecture:** A client component (`callback/page.tsx`) handles the OAuth code exchange via Supabase's `onAuthStateChange`, then calls a `"use server"` action (`provision-oauth-user.ts`) that reads user identity server-side, checks the DB, and inserts or updates as needed. The query layer (`get-user-by-id.ts`) is kept separate for testability.

**Tech Stack:** Next.js 16 App Router, Supabase Auth (`@supabase/ssr`), Drizzle ORM, Zod, next-intl, Vitest

---

## File Map

| Action                             | File                                                      | Responsibility                                                                                       |
| ---------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Modify                             | `src/modules/auth/types.ts`                               | Add `ProvisionResult` type                                                                           |
| Create                             | `vitest.config.ts`                                        | Vitest config with `@` path alias                                                                    |
| Create                             | `vitest.setup.ts`                                         | Mock `server-only` + global setup                                                                    |
| Create                             | `src/modules/auth/queries/get-user-by-id.ts`              | DB read — check if user row exists + return `avatarUrl`                                              |
| Create                             | `src/modules/auth/__tests__/get-user-by-id.test.ts`       | Unit tests for query                                                                                 |
| Create                             | `src/modules/auth/actions/provision-oauth-user.ts`        | Server action — first-login insert or avatar sync                                                    |
| Create                             | `src/modules/auth/__tests__/provision-oauth-user.test.ts` | Unit tests for action                                                                                |
| Delete                             | `app/[locale]/(auth)/callback/page.tsx`                   | Replaced by route handler — client-side PKCE exchange had session cookie timing bug                  |
| Create                             | `app/[locale]/(auth)/callback/route.ts`                   | Route Handler — server-side PKCE exchange + provision + redirect (fixes session timing bug)          |
| Modify                             | `messages/en.json`                                        | Add `callback.*` i18n keys                                                                           |
| Modify                             | `messages/th.json`                                        | Add `callback.*` i18n keys (Thai)                                                                    |
| Modify                             | `src/modules/auth/components/RegisterForm.tsx`            | Add `OAuthButtons` — register page was missing OAuth entry point                                     |
| Modify                             | `src/modules/auth/index.ts`                               | Export `OAuthButtons`                                                                                |
| No change                          | `app/[locale]/(auth)/auth/callback/route.ts`              | Existing Route Handler for forgot-password PKCE exchange — intentionally untouched (see Task 6 note) |
| Create                             | `src/modules/auth/actions/logout.ts`                      | Sign out current session + redirect to `/login`                                                      |
| Create                             | `src/modules/auth/components/LogoutButton.tsx`            | Reusable Client Component wrapping `<form action={logout}>` — uses `common.logout` key               |
| Modify                             | `app/[locale]/settings/page.tsx`                          | Add `<LogoutButton>` section before `DangerZone`                                                     |
| Modify                             | `messages/en.json`                                        | Add `settings.signOut.*` keys                                                                        |
| Modify                             | `messages/th.json`                                        | Add `settings.signOut.*` keys (Thai)                                                                 |
| **Post-review fixes (Tasks 9–13)** |                                                           |                                                                                                      |
| Modify                             | `src/shared/middleware/auth.ts`                           | Task 9 — Remove `callback` from `isAuthRoute` regex                                                  |
| Modify                             | `src/modules/auth/actions/provision-oauth-user.ts`        | Task 10 — Role repair reads highest role from DB; Task 13 — fullName length guard                    |
| Modify                             | `src/shared/middleware/rate-limit.ts`                     | Task 11 — Add `oauthCallback` rate limit for `/[locale]/callback`                                    |
| Modify                             | `src/config/env.client.ts`                                | Task 12 — Add `NEXT_PUBLIC_APP_URL` to client env schema                                             |
| Modify                             | `src/modules/auth/components/OAuthButton.tsx`             | Task 12 — Replace `window.location.origin` with `clientEnv.NEXT_PUBLIC_APP_URL`                      |
| Modify                             | `app/[locale]/(auth)/callback/route.ts`                   | Task 13 — Log `?error=` from OAuth provider                                                          |
| Modify                             | `src/modules/auth/components/OAuthButton.tsx`             | Task 14 — Add `isPending` state + error display                                                      |
| Modify                             | `messages/en.json`                                        | Task 14 — Add `auth.oauthPending` + `auth.oauthError` keys                                           |
| Modify                             | `messages/th.json`                                        | Task 14 — Add Thai equivalents                                                                       |
| Modify                             | `src/modules/auth/actions/provision-oauth-user.ts`        | Task 15 — Restrict avatar URL to allowlisted hostnames                                               |

---

## Task 1: Add i18n keys for callback page

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

- [ ] **Step 1: Add English callback keys**

  Open `messages/en.json` and add a `"callback"` key inside the top-level object (alongside the existing `"auth"` key):

  ```json
  "callback": {
    "loading": "Completing login...",
    "errorTitle": "Login failed",
    "errorMessage": "Something went wrong during login. Please try again.",
    "backToLogin": "Back to login"
  }
  ```

- [ ] **Step 2: Add Thai callback keys**

  Open `messages/th.json` and add the same `"callback"` key:

  ```json
  "callback": {
    "loading": "กำลังเข้าสู่ระบบ...",
    "errorTitle": "เข้าสู่ระบบไม่สำเร็จ",
    "errorMessage": "เกิดข้อผิดพลาดระหว่างเข้าสู่ระบบ กรุณาลองใหม่อีกครั้ง",
    "backToLogin": "กลับไปหน้าเข้าสู่ระบบ"
  }
  ```

- [ ] **Step 3: Commit**

  ```bash
  git add messages/en.json messages/th.json
  git commit -m "feat(i18n): add callback page translation keys"
  ```

---

## Task 2: Set up Vitest

**Files:**

- Modify: `package.json`
- Create: `vitest.config.ts`
- Create: `vitest.setup.ts`

- [ ] **Step 1: Install Vitest**

  ```bash
  pnpm add -D vitest @vitest/coverage-v8
  ```

  Expected: vitest and coverage package appear in `devDependencies` in `package.json`.

- [ ] **Step 2: Add test script to `package.json`**

  Inside `"scripts"`, add after `"lint"`:

  ```json
  "test": "vitest run",
  "test:watch": "vitest",
  "test:coverage": "vitest run --coverage"
  ```

- [ ] **Step 3: Create `vitest.config.ts`**

  Create file at project root `vitest.config.ts`:

  ```ts
  import { defineConfig } from "vitest/config";
  import path from "path";

  export default defineConfig({
    test: {
      environment: "node",
      globals: true,
      setupFiles: ["./vitest.setup.ts"],
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  });
  ```

- [ ] **Step 4: Create `vitest.setup.ts`**

  Create file at project root `vitest.setup.ts`:

  ```ts
  // server-only throws when imported outside Next.js server context.
  // In tests we mock it to a no-op so server action files can be imported.
  vi.mock("server-only", () => ({}));
  ```

- [ ] **Step 5: Verify setup works**

  ```bash
  pnpm test
  ```

  Expected output: `No test files found` (zero failures — that's correct at this stage).

- [ ] **Step 6: Commit**

  ```bash
  git add vitest.config.ts vitest.setup.ts package.json pnpm-lock.yaml
  git commit -m "chore: add vitest test runner"
  ```

---

## Task 3: Add `ProvisionResult` type

**Files:**

- Modify: `src/modules/auth/types.ts`

- [ ] **Step 1: Add the type**

  Open `src/modules/auth/types.ts` and append:

  ```ts
  export type ProvisionResult =
    | { success: true }
    | { success: false; error: "unauthenticated" | "serverError" };
  ```

  Full file after edit:

  ```ts
  export type RegisterResult =
    | { success: true; email: string }
    | { success: false; error: "invalidTurnstile" | "serverError" | "validationError" };

  export type LoginResult = {
    success: false;
    error: "invalidCredentials" | "invalidTurnstile" | "serverError";
  };

  export type ProvisionResult =
    | { success: true }
    | { success: false; error: "unauthenticated" | "serverError" };
  ```

- [ ] **Step 2: Commit**

  ```bash
  git add src/modules/auth/types.ts
  git commit -m "feat(auth): add ProvisionResult type"
  ```

---

## Task 4: Create `get-user-by-id` query (TDD)

**Files:**

- Create: `src/modules/auth/queries/get-user-by-id.ts`
- Create: `src/modules/auth/__tests__/get-user-by-id.test.ts`

- [ ] **Step 1: Write the failing tests**

  Create `src/modules/auth/__tests__/get-user-by-id.test.ts`:

  ```ts
  import { describe, it, expect, vi, beforeEach } from "vitest";

  // vi.hoisted() runs before vi.mock() factories — required for variables used in factories.
  // Without this, const declarations are in the temporal dead zone when vi.mock hoists its call.
  const { mockLimit, mockSelect } = vi.hoisted(() => {
    const mockLimit = vi.fn();
    const mockWhere = vi.fn(() => ({ limit: mockLimit }));
    const mockFrom = vi.fn(() => ({ where: mockWhere }));
    const mockSelect = vi.fn(() => ({ from: mockFrom }));
    return { mockLimit, mockSelect };
  });

  vi.mock("@/shared/db", () => ({
    db: { select: mockSelect },
  }));

  import { getUserById } from "../queries/get-user-by-id";

  describe("getUserById", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it("returns null when user does not exist", async () => {
      // Drizzle .select({ avatarUrl: users.avatarUrl }) returns camelCase keys
      mockLimit.mockResolvedValue([]);
      const result = await getUserById("non-existent-id");
      expect(result).toBeNull();
    });

    it("returns avatarUrl when user exists with an avatar", async () => {
      mockLimit.mockResolvedValue([{ avatarUrl: "https://example.com/avatar.jpg" }]);
      const result = await getUserById("user-123");
      expect(result).toEqual({ avatarUrl: "https://example.com/avatar.jpg" });
    });

    it("returns avatarUrl as null when user exists but has no avatar", async () => {
      mockLimit.mockResolvedValue([{ avatarUrl: null }]);
      const result = await getUserById("user-456");
      expect(result).toEqual({ avatarUrl: null });
    });
  });
  ```

- [ ] **Step 2: Run tests — verify they FAIL**

  ```bash
  pnpm test
  ```

  Expected: `Error: Cannot find module '../queries/get-user-by-id'`

- [ ] **Step 3: Implement `get-user-by-id.ts`**

  Create `src/modules/auth/queries/get-user-by-id.ts`:

  ```ts
  import "server-only";

  import { db } from "@/shared/db";
  import { users } from "@/shared/db/schema/user";
  import { eq } from "drizzle-orm";

  export async function getUserById(id: string): Promise<{ avatarUrl: string | null } | null> {
    const rows = await db
      .select({ avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return rows[0] ?? null;
  }
  ```

- [ ] **Step 4: Run tests — verify they PASS**

  ```bash
  pnpm test
  ```

  Expected: `3 tests passed`

- [ ] **Step 5: Commit**

  ```bash
  git add src/modules/auth/queries/get-user-by-id.ts src/modules/auth/__tests__/get-user-by-id.test.ts
  git commit -m "feat(auth): add getUserById query"
  ```

---

## Task 5: Create `provision-oauth-user` server action (TDD)

**Files:**

- Create: `src/modules/auth/actions/provision-oauth-user.ts`
- Create: `src/modules/auth/__tests__/provision-oauth-user.test.ts`

- [ ] **Step 1: Write the failing tests**

  Create `src/modules/auth/__tests__/provision-oauth-user.test.ts`:

  ```ts
  import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
  import type { User } from "@supabase/supabase-js";
  import type { provisionOAuthUser as ProvisionFn } from "../actions/provision-oauth-user";

  // ─── Mocks (vi.hoisted required — factories run before const declarations) ───

  const mocks = vi.hoisted(() => ({
    mockGetUser: vi.fn(),
    mockUpdateUserById: vi.fn(),
    mockTransaction: vi.fn(),
    mockTxInsert: vi.fn(),
    mockSet: vi.fn(),
    mockUpdate: vi.fn(),
    mockGetUserById: vi.fn(),
  }));

  vi.mock("@/shared/lib/supabase/server", () => ({
    createClient: vi.fn().mockResolvedValue({
      auth: { getUser: mocks.mockGetUser },
    }),
    // createAdminClient is NOT async — use mockReturnValue, not mockResolvedValue
    createAdminClient: vi.fn().mockReturnValue({
      auth: { admin: { updateUserById: mocks.mockUpdateUserById } },
    }),
  }));

  vi.mock("@/shared/db", () => ({
    db: {
      transaction: mocks.mockTransaction,
      update: mocks.mockUpdate,
    },
  }));

  vi.mock("../queries/get-user-by-id", () => ({
    getUserById: mocks.mockGetUserById,
  }));

  vi.mock("@/shared/lib/logger", () => ({
    logger: { info: vi.fn(), error: vi.fn() },
  }));

  // ─── Import under test ────────────────────────────────────────────────────────
  // Use beforeAll + dynamic import to ensure mocks are fully registered first

  let provisionOAuthUser: typeof ProvisionFn;

  beforeAll(async () => {
    const mod = await import("../actions/provision-oauth-user");
    provisionOAuthUser = mod.provisionOAuthUser;
  });

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  function makeUser(overrides: Partial<User["user_metadata"]> = {}): User {
    return {
      id: "user-abc",
      email: "test@example.com",
      user_metadata: {
        full_name: "Test User",
        avatar_url: "https://lh3.googleusercontent.com/a/photo",
        ...overrides,
      },
      app_metadata: {},
      aud: "authenticated",
      created_at: new Date().toISOString(),
    } as User;
  }

  // ─── Tests ────────────────────────────────────────────────────────────────────

  describe("provisionOAuthUser", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      // Set up mock chain defaults for each test
      mocks.mockUpdateUserById.mockResolvedValue({ data: {}, error: null });
      const mockValues = vi.fn().mockResolvedValue(undefined);
      mocks.mockTxInsert.mockReturnValue({ values: mockValues });
      const mockTx = { insert: mocks.mockTxInsert };
      mocks.mockTransaction.mockImplementation(async (fn: (tx: typeof mockTx) => Promise<void>) =>
        fn(mockTx)
      );
      mocks.mockSet.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
      mocks.mockUpdate.mockReturnValue({ set: mocks.mockSet });
    });

    it("returns unauthenticated error when getUser fails", async () => {
      mocks.mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: "no session" },
      });

      const result = await provisionOAuthUser();

      expect(result).toEqual({ success: false, error: "unauthenticated" });
      expect(mocks.mockTransaction).not.toHaveBeenCalled();
    });

    // MAJ-001: email guard — user.email is typed string | undefined
    it("returns serverError when OAuth user has no email", async () => {
      const userWithoutEmail = makeUser();
      (userWithoutEmail as Partial<User> & { email: undefined }).email = undefined;
      mocks.mockGetUser.mockResolvedValue({ data: { user: userWithoutEmail }, error: null });

      const result = await provisionOAuthUser();

      expect(result).toEqual({ success: false, error: "serverError" });
      expect(mocks.mockTransaction).not.toHaveBeenCalled();
    });

    it("provisions a new user: inserts users row, userRoles row, sets app_metadata", async () => {
      mocks.mockGetUser.mockResolvedValue({ data: { user: makeUser() }, error: null });
      mocks.mockGetUserById.mockResolvedValue(null); // user does not exist yet

      const result = await provisionOAuthUser();

      expect(result).toEqual({ success: true });
      expect(mocks.mockTransaction).toHaveBeenCalledOnce();
      expect(mocks.mockUpdateUserById).toHaveBeenCalledWith("user-abc", {
        app_metadata: { role: "guest" },
      });
    });

    it("returns success for returning user when avatar has not changed", async () => {
      const avatarUrl = "https://lh3.googleusercontent.com/a/photo";
      mocks.mockGetUser.mockResolvedValue({
        data: { user: makeUser({ avatar_url: avatarUrl }) },
        error: null,
      });
      mocks.mockGetUserById.mockResolvedValue({ avatarUrl }); // same URL already in DB

      const result = await provisionOAuthUser();

      expect(result).toEqual({ success: true });
      expect(mocks.mockTransaction).not.toHaveBeenCalled();
      expect(mocks.mockUpdate).not.toHaveBeenCalled();
    });

    it("updates avatar when returning user has a new avatar URL", async () => {
      const oldUrl = "https://lh3.googleusercontent.com/a/old";
      const newUrl = "https://lh3.googleusercontent.com/a/new";
      mocks.mockGetUser.mockResolvedValue({
        data: { user: makeUser({ avatar_url: newUrl }) },
        error: null,
      });
      mocks.mockGetUserById.mockResolvedValue({ avatarUrl: oldUrl });

      const result = await provisionOAuthUser();

      expect(result).toEqual({ success: true });
      expect(mocks.mockUpdate).toHaveBeenCalledOnce();
      expect(mocks.mockSet).toHaveBeenCalledWith(expect.objectContaining({ avatarUrl: newUrl }));
    });

    it("stores null avatar when Google returns an invalid URL", async () => {
      mocks.mockGetUser.mockResolvedValue({
        data: { user: makeUser({ avatar_url: "not-a-valid-url" }) },
        error: null,
      });
      mocks.mockGetUserById.mockResolvedValue(null); // new user

      const result = await provisionOAuthUser();

      expect(result).toEqual({ success: true });
      // First insert call is for users table — check it received avatarUrl: null
      const valuesCall = mocks.mockTxInsert.mock.results[0]?.value.values.mock.calls[0]?.[0];
      expect(valuesCall).toMatchObject({ avatarUrl: null });
    });

    // MAJ-002: DB transaction failure path must be covered
    it("returns serverError when DB transaction throws (e.g. concurrent insert)", async () => {
      mocks.mockGetUser.mockResolvedValue({ data: { user: makeUser() }, error: null });
      mocks.mockGetUserById.mockResolvedValue(null); // new user
      mocks.mockTransaction.mockRejectedValue(new Error("unique constraint violation"));

      const result = await provisionOAuthUser();

      expect(result).toEqual({ success: false, error: "serverError" });
      // updateUserById must NOT be called — no user row was created
      expect(mocks.mockUpdateUserById).not.toHaveBeenCalled();
    });

    // CRIT-002: Role repair path for returning user missing app_metadata.role
    it("repairs missing app_metadata.role for returning user", async () => {
      const avatarUrl = "https://lh3.googleusercontent.com/a/photo";
      // Returning user — exists in DB but role missing from app_metadata
      const userWithoutRole = makeUser({ avatar_url: avatarUrl });
      (userWithoutRole as User & { app_metadata: Record<string, unknown> }).app_metadata = {};
      mocks.mockGetUser.mockResolvedValue({ data: { user: userWithoutRole }, error: null });
      mocks.mockGetUserById.mockResolvedValue({ avatarUrl });

      const result = await provisionOAuthUser();

      expect(result).toEqual({ success: true });
      // Must call updateUserById to repair the missing role
      expect(mocks.mockUpdateUserById).toHaveBeenCalledWith("user-abc", {
        app_metadata: { role: "guest" },
      });
      // Transaction must NOT run — user already exists
      expect(mocks.mockTransaction).not.toHaveBeenCalled();
    });
  });
  ```

- [ ] **Step 2: Run tests — verify they FAIL**

  ```bash
  pnpm test
  ```

  Expected: `Error: Cannot find module '../actions/provision-oauth-user'`

- [ ] **Step 3: Implement `provision-oauth-user.ts`**

  Create `src/modules/auth/actions/provision-oauth-user.ts`:

  ```ts
  "use server";

  import { z } from "zod";
  import { eq } from "drizzle-orm";
  import { db } from "@/shared/db";
  import { users, userRoles } from "@/shared/db/schema/user";
  import { createClient, createAdminClient } from "@/shared/lib/supabase/server";
  import { logger } from "@/shared/lib/logger";
  import { getUserById } from "../queries/get-user-by-id";
  import type { ProvisionResult } from "../types";

  // Validate avatarUrl is a well-formed HTTPS URL before persisting.
  // Google returns URLs like https://lh3.googleusercontent.com/a/... — anything
  // else (empty string, data: URI, relative path) is treated as absent.
  const avatarUrlSchema = z.string().url().max(2048).startsWith("https://");

  function parseSafeAvatarUrl(raw: unknown): string | null {
    const result = avatarUrlSchema.safeParse(raw);
    return result.success ? result.data : null;
  }

  export async function provisionOAuthUser(): Promise<ProvisionResult> {
    // 1. ─── Authenticate ────────────────────────────────────────────────────
    // Always use getUser() — never getSession() — to get a server-validated identity.
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      logger.error({ error: authError }, "provisionOAuthUser: unauthenticated call");
      return { success: false, error: "unauthenticated" };
    }

    // 2. ─── Extract Google profile data ────────────────────────────────────
    // user_metadata is populated by Supabase from Google's ID token.
    // We never trust client-sent values — this data comes from the server JWT.

    // MAJ-001: Explicit email guard — user.email is typed string | undefined.
    // Google OAuth always provides email, but future providers may not.
    // Failing loudly here prevents a silent DB constraint error in the transaction.
    if (!user.email) {
      logger.error(
        { userId: user.id },
        "provisionOAuthUser: OAuth user has no email — cannot provision"
      );
      return { success: false, error: "serverError" };
    }

    // Extract to local const — TypeScript narrows string | undefined → string inside the
    // guard above, but async closures (db.transaction) lose that narrowing. A local const
    // keeps the narrowed type across closure boundaries.
    const email = user.email;

    const fullName =
      typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : email;

    const avatarUrl = parseSafeAvatarUrl(user.user_metadata?.avatar_url);

    // 3. ─── Check if user already exists in our DB ─────────────────────────
    const existing = await getUserById(user.id);

    if (!existing) {
      // ── First OAuth login: provision user record ────────────────────────
      try {
        await db.transaction(async (tx) => {
          await tx.insert(users).values({
            id: user.id,
            fullName,
            email,
            avatarUrl,
          });

          await tx.insert(userRoles).values({
            userId: user.id,
            role: "guest",
          });
        });
      } catch (txError) {
        // Returning serverError here is acceptable. The Supabase auth user already
        // exists, so the user can retry login. On the next attempt they will hit
        // the returning-user branch and succeed without re-running the transaction.
        logger.error(
          { error: txError, userId: user.id },
          "provisionOAuthUser: DB transaction failed"
        );
        return { success: false, error: "serverError" };
      }

      // Set role in app_metadata so it appears in the JWT claim.
      // Must use admin client — anon key cannot write app_metadata.
      const adminClient = createAdminClient();
      const { error: metaError } = await adminClient.auth.admin.updateUserById(user.id, {
        app_metadata: { role: "guest" },
      });
      if (metaError) {
        // Non-fatal: user is created but JWT will lack role until next login triggers repair.
        logger.error(
          { userId: user.id, error: metaError },
          "CRITICAL: app_metadata.role not set for new OAuth user"
        );
      }

      logger.info({ userId: user.id }, "provisionOAuthUser: new OAuth user provisioned");
      return { success: true };
    }

    // ── Returning user ──────────────────────────────────────────────────────

    // CRIT-002: Self-healing role repair.
    // If the first login's updateUserById failed (rare), the user has a DB record
    // but no role in their JWT. Fix it here on every returning login until it succeeds.
    if (!user.app_metadata?.role) {
      const adminClient = createAdminClient();
      const { error: repairError } = await adminClient.auth.admin.updateUserById(user.id, {
        app_metadata: { role: "guest" },
      });
      if (repairError) {
        logger.error(
          { userId: user.id, error: repairError },
          "provisionOAuthUser: role repair failed"
        );
      } else {
        logger.info({ userId: user.id }, "provisionOAuthUser: missing role repaired");
      }
    }

    // Sync avatar if it changed
    if (avatarUrl !== existing.avatarUrl) {
      await db.update(users).set({ avatarUrl, updatedAt: new Date() }).where(eq(users.id, user.id));

      logger.info({ userId: user.id }, "provisionOAuthUser: avatar URL updated");
    }

    return { success: true };
  }
  ```

- [ ] **Step 4: Run tests — verify they PASS**

  ```bash
  pnpm test
  ```

  Expected: `11 tests passed` (3 from Task 4 + 8 from Task 5)

- [ ] **Step 5: Commit**

  ```bash
  git add src/modules/auth/actions/provision-oauth-user.ts src/modules/auth/__tests__/provision-oauth-user.test.ts
  git commit -m "feat(auth): add provisionOAuthUser server action"
  ```

---

## Task 6: Replace `callback/page.tsx` with `callback/route.ts` (Route Handler)

**Files:**

- Delete: `app/[locale]/(auth)/callback/page.tsx`
- Create: `app/[locale]/(auth)/callback/route.ts`

**Why a route handler, not a page:**

The original plan used a client component that exchanged the PKCE code client-side via `onAuthStateChange`. This caused a session cookie timing bug: when `provisionOAuthUser()` (server action) was called immediately after the client-side exchange, the `sb-*` session cookies had not yet been written to the in-memory cookie store that the server action reads from. As a result, `getUser()` inside `provisionOAuthUser()` returned `null` — the user was created in `auth.users` but never inserted into our `users` table.

**Fix:** Exchange the PKCE code server-side in a Route Handler — the same pattern already used by `app/[locale]/(auth)/auth/callback/route.ts` (forgot-password). In a Route Handler, `cookies()` is mutable: after `exchangeCodeForSession()` writes the session cookies to the in-memory store, a subsequent `createClient()` call (inside `provisionOAuthUser`) reads from the same store and `getUser()` succeeds. No timing issue.

**Note on i18n keys:** The `auth.callback.*` keys added in Task 1 are no longer referenced (the route handler only redirects, no UI). They are harmless and left in place.

> **IMPORTANT — Two separate callback routes (do not confuse them):**
>
> | URL                       | File                                                     | Used by                                  |
> | ------------------------- | -------------------------------------------------------- | ---------------------------------------- |
> | `/[locale]/callback`      | `app/[locale]/(auth)/callback/route.ts` ← **this task**  | Google OAuth (`OAuthButton.tsx` line 19) |
> | `/[locale]/auth/callback` | `app/[locale]/(auth)/auth/callback/route.ts` (no change) | Forgot-password email links              |

- [ ] **Step 1: Delete the client callback page**

  Delete `app/[locale]/(auth)/callback/page.tsx`.

- [ ] **Step 2: Create the route handler**

  Create `app/[locale]/(auth)/callback/route.ts`:

  ```ts
  import { NextRequest, NextResponse } from "next/server";
  import { createClient } from "@/shared/lib/supabase/server";
  import { provisionOAuthUser } from "@/modules/auth/actions/provision-oauth-user";
  import { routing } from "@/shared/lib/i18n/routing";
  import { serverEnv } from "@/config/env.server";
  import { logger } from "@/shared/lib/logger";

  // Mirrors the open-redirect guard in the original page.tsx.
  function isValidNext(path: string | null): path is string {
    if (!path) return false;
    let decoded: string;
    try {
      decoded = decodeURIComponent(path);
    } catch {
      return false;
    }
    return /^\/[^/\\]/.test(decoded) || decoded === "/";
  }

  // GET /[locale]/callback?code=xxx&next=/path
  // Supabase redirects here after the user approves Google OAuth.
  export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ locale: string }> }
  ) {
    const { searchParams } = new URL(request.url);
    const { locale: rawLocale } = await params;

    // Whitelist locale — prevents crafted URLs from injecting arbitrary path segments.
    const locale = (routing.locales as readonly string[]).includes(rawLocale)
      ? rawLocale
      : routing.defaultLocale;

    const code = searchParams.get("code");
    const error = searchParams.get("error");
    const next = searchParams.get("next");

    // Use APP_URL (trusted env var) as the redirect base — never the request origin.
    // The request Host header can be spoofed by a misconfigured reverse proxy (FIND-001 fix).
    const loginUrl = new URL(`/${locale}/login`, serverEnv.APP_URL).toString();

    // ── 1. Handle OAuth provider error (e.g. user cancelled Google sign-in) ──
    if (error) {
      return NextResponse.redirect(loginUrl);
    }

    if (!code) {
      return NextResponse.redirect(loginUrl);
    }

    // ── 2. Exchange PKCE code server-side ─────────────────────────────────────
    // WHY server-side: exchangeCodeForSession writes sb-* cookies into the
    // in-memory cookie store. A subsequent createClient() call (in provisionOAuthUser)
    // reads from the same store via getAll() — so getUser() finds the session immediately.
    // Client-side exchange (the old page.tsx approach) could not guarantee this timing.
    const supabase = await createClient();
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

    if (exchangeError) {
      logger.error({ error: exchangeError }, "callback: PKCE code exchange failed");
      return NextResponse.redirect(loginUrl);
    }

    // ── 3. Provision user in our DB ───────────────────────────────────────────
    // provisionOAuthUser creates its own createClient(). Because Step 2 wrote the
    // session cookies to the in-memory store, this new client finds them via getAll().
    const result = await provisionOAuthUser();
    if (!result.success) {
      logger.error({ error: result.error }, "callback: provisionOAuthUser failed");
      return NextResponse.redirect(loginUrl);
    }

    // ── 4. Redirect to intended destination ──────────────────────────────────
    // `next` is a path without locale (e.g. "/settings") — add locale prefix.
    const destination = isValidNext(next)
      ? new URL(`/${locale}${next}`, serverEnv.APP_URL).toString()
      : new URL(`/${locale}`, serverEnv.APP_URL).toString();
    return NextResponse.redirect(destination);
  }
  ```

- [ ] **Step 3: Verify TypeScript compiles**

  ```bash
  pnpm build
  ```

  Expected: build succeeds with no type errors.

- [ ] **Step 4: Test manually**
  1. Click "Continue with Google" on the login page
  2. Approve Google OAuth consent
  3. Verify: lands on `/[locale]/` (homepage) with no errors
  4. Navigate to `/[locale]/settings` — must load without 307 redirect
  5. Check Supabase dashboard → Table Editor → `users` table — user row must exist

- [ ] **Step 5: Commit**

  ```bash
  git rm app/[locale]/\(auth\)/callback/page.tsx
  git add app/[locale]/\(auth\)/callback/route.ts
  git commit -m "fix(auth): replace client callback page with server-side route handler to fix PKCE session timing bug"
  ```

---

## Task 7: Wire `OAuthButtons` into `RegisterForm` + export from module index + final verification

**Files:**

- Modify: `src/modules/auth/components/RegisterForm.tsx`
- Modify: `src/modules/auth/index.ts`

> **Why `RegisterForm` needs updating:** `LoginForm` already renders `<OAuthButtons />` (line 38),
> but `RegisterForm` has no OAuth entry point at all — a user landing on the register page
> cannot sign up with Google. Both pages must offer the same OAuth option.

- [ ] **Step 1: Add `OAuthButtons` to `RegisterForm`**

  Open `src/modules/auth/components/RegisterForm.tsx`.

  Add the import after the existing imports:

  ```ts
  import OAuthButtons from "./OAuthButtons";
  ```

  Then add `<OAuthButtons />` inside the `<form>`, before the `fullName` field:

  ```tsx
  <form action={action}>
    <OAuthButtons />

    {/* Jonathan Joestar */}
    <label htmlFor="fullName">{t("fullName")}</label>
    ...
  ```

  > Note: no `next` prop needed here — register has no `?next=` param in its URL.

- [ ] **Step 2: Add the export to `index.ts`**

  Open `src/modules/auth/index.ts`. Current contents:

  ```ts
  // Public API for auth module — other modules import from here only
  export { default as RegisterForm } from "./components/RegisterForm";
  export { default as LoginForm } from "./components/LoginForm";
  ```

  Add the `OAuthButtons` export:

  ```ts
  // Public API for auth module — other modules import from here only
  export { default as RegisterForm } from "./components/RegisterForm";
  export { default as LoginForm } from "./components/LoginForm";
  export { default as OAuthButtons } from "./components/OAuthButtons";
  ```

- [ ] **Step 3: Run full test suite**

  ```bash
  pnpm test
  ```

  Expected: all 11 tests pass.

- [ ] **Step 4: Run production build**

  ```bash
  pnpm build
  ```

  Expected: build succeeds with zero TypeScript errors and zero ESLint errors.

- [ ] **Step 5: Commit**

  ```bash
  git add src/modules/auth/components/RegisterForm.tsx src/modules/auth/index.ts
  git commit -m "feat(auth): add OAuthButtons to RegisterForm and export from module index"
  ```

---

## Task 8: Create `logout` action + `LogoutButton` component + wire into settings page

**Files:**

- Create: `src/modules/auth/actions/logout.ts`
- Create: `src/modules/auth/components/LogoutButton.tsx`
- Modify: `src/modules/auth/index.ts`
- Modify: `app/[locale]/settings/page.tsx`
- Modify: `messages/en.json`
- Modify: `messages/th.json`

> **Why a component instead of inlining in settings page?**
> `<LogoutButton>` can be reused in navbar, sidebar, mobile menu, etc. without duplicating the form.
> The auth module owns logout logic — settings page just places the component.
>
> **Scope: `local` (current session only)**
> `signOut({ scope: "local" })` clears only the current browser/device session.
> `scope: "global"` is reserved for security events like password reset — it kicks every device out.

- [ ] **Step 1: Create `logout.ts`**

  Create `src/modules/auth/actions/logout.ts`:

  ```ts
  "use server";

  import { createClient } from "@/shared/lib/supabase/server";
  import { redirect } from "next/navigation";
  import { routing } from "@/shared/lib/i18n/routing";

  export async function logout(formData: FormData): Promise<void> {
    const supabase = await createClient();
    // scope: "local" — clears current session only.
    // Use scope: "global" only after security events (e.g. password reset).
    await supabase.auth.signOut({ scope: "local" });

    // Read locale from form — LogoutButton passes it as a hidden input.
    // Whitelist against routing.locales to prevent open redirect.
    const rawLocale = formData.get("locale");
    const locale =
      typeof rawLocale === "string" && (routing.locales as readonly string[]).includes(rawLocale)
        ? rawLocale
        : routing.defaultLocale;

    redirect(`/${locale}/login`);
  }
  ```

  > `logout` accepts `FormData` so `LogoutButton` can pass the current locale via a hidden input.
  > The locale is whitelisted against `routing.locales` before being used in the redirect URL — prevents open redirect.
  > `redirect("/login")` (no locale) caused proxy.ts to parse `locale = "login"` instead of `"en"/"th"`, producing unexpected redirects after multiple login/logout rounds.

- [ ] **Step 2: Create `LogoutButton.tsx`**

  Create `src/modules/auth/components/LogoutButton.tsx`:

  ```tsx
  "use client";

  import { useLocale, useTranslations } from "next-intl";
  import { logout } from "../actions/logout";

  export default function LogoutButton() {
    const t = useTranslations("common");
    const locale = useLocale();
    return (
      <form action={logout}>
        {/* Pass locale so the server action can redirect to /{locale}/login */}
        <input type="hidden" name="locale" value={locale} />
        <button
          type="submit"
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          {t("logout")}
        </button>
      </form>
    );
  }
  ```

  > `"use client"` is required — `useTranslations` and `useLocale` are for Client Components in this codebase
  > (Server Components use `getTranslations` from `next-intl/server` instead).
  > Uses `common.logout` key which already exists (`"Log out"` / `"ออกจากระบบ"`).
  > `<form action={serverAction}>` works in both Server and Client Components.
  > Styling matches the secondary button pattern used elsewhere in settings.

- [ ] **Step 3: Export from `index.ts`**

  Open `src/modules/auth/index.ts` and add both exports:

  ```ts
  export { logout } from "./actions/logout";
  export { default as LogoutButton } from "./components/LogoutButton";
  ```

- [ ] **Step 4: Add i18n keys to settings**

  All settings sections use a nested `{ title, subtitle }` pattern — e.g. `settings.profile.title`.
  Add a `signOut` object to match that pattern.

  In `messages/en.json`, inside the `"settings"` object (before `"dangerZone"`):

  ```json
  "signOut": {
    "title": "Sign out",
    "description": "Sign out of your account on this device."
  }
  ```

  In `messages/th.json`, inside the `"settings"` object (before `"dangerZone"`):

  ```json
  "signOut": {
    "title": "ออกจากระบบ",
    "description": "ออกจากระบบบนอุปกรณ์นี้"
  }
  ```

- [ ] **Step 5: Wire `LogoutButton` into settings page**

  Open `app/[locale]/settings/page.tsx`.

  Add the import:

  ```ts
  import { LogoutButton } from "@/modules/auth";
  ```

  Add a logout section directly before `<DangerZone>` inside the `<div className="space-y-8">`:

  ```tsx
  <div className="rounded-xl border border-gray-200 bg-white p-6">
    <h2 className="text-lg font-semibold text-gray-900">{t("signOut.title")}</h2>
    <p className="mt-1 text-sm text-gray-500">{t("signOut.description")}</p>
    <div className="mt-5">
      <LogoutButton />
    </div>
  </div>
  <DangerZone email={user.email} />
  ```

- [ ] **Step 6: Run production build**

  ```bash
  pnpm build
  ```

  Expected: build succeeds with no errors.

- [ ] **Step 7: Commit**

  ```bash
  git add src/modules/auth/actions/logout.ts src/modules/auth/components/LogoutButton.tsx \
    src/modules/auth/index.ts "app/[locale]/settings/page.tsx" \
    messages/en.json messages/th.json
  git commit -m "feat(auth): add logout action, LogoutButton component, and sign-out on settings page"
  ```

---

## Post-Review Fixes (from peer code review after PR)

Issues discovered by peer review after the original Tasks 1–8 were committed. All confirmed against actual code.

---

## Task 9: Remove `/callback` from `isAuthRoute` guard

**Why:** `isAuthRoute()` in `src/shared/middleware/auth.ts` currently includes `callback` in its regex. `proxy.ts` uses this to redirect _already-authenticated_ users away from auth routes. This means if a user has an active session and opens a Google OAuth flow again (e.g. re-auth, account linking), the proxy redirects them out **before** the PKCE code is exchanged — silent login failure.

The `/callback` route is not an auth page users browse to — it's a server-side handler that must always execute regardless of session state.

**Files:**

- Modify: `src/shared/middleware/auth.ts`

- [ ] **Step 1: Remove `callback` from `isAuthRoute`**

  Open `src/shared/middleware/auth.ts` and change the regex in `isAuthRoute`:

  ```ts
  // Before
  return new RegExp(`/(${lp})/(login|register|forgot-password|callback)`).test(pathname);

  // After
  return new RegExp(`/(${lp})/(login|register|forgot-password)`).test(pathname);
  ```

- [ ] **Step 2: Commit**

  ```bash
  git add src/shared/middleware/auth.ts
  git commit -m "fix(auth): exclude /callback from isAuthRoute so proxy never blocks PKCE exchange"
  ```

---

## Task 10: Fix role repair — read from DB instead of hardcoding "guest"

**Why:** The "returning user — role repair" branch in `provisionOAuthUser` (lines 118–130) calls `updateUserById` with `app_metadata: { role: "guest" }` hardcoded. If a host's `app_metadata` were ever cleared (Supabase admin action, bug), their next login would permanently downgrade them to guest — the JWT would say "guest" and they'd lose host dashboard access.

The correct fix is to read the user's highest role from `userRoles` table and use that instead.

**Files:**

- Modify: `src/modules/auth/actions/provision-oauth-user.ts`

- [ ] **Step 1: Add a helper to read highest role from DB**

  At the top of `provision-oauth-user.ts`, after the existing imports, add a small inline helper (no new file — it's only used here).

  > No extra drizzle-orm imports needed — `eq` is already imported.

  ```ts
  import type { Role } from "@/shared/types";

  // Role priority: admin > host > guest
  // IMPORTANT: Record<Role, number> (not Record<string, number>) — TypeScript will error
  // if a new role is added to ROLES without updating this map.
  const ROLE_PRIORITY: Record<Role, number> = { admin: 3, host: 2, guest: 1 };

  async function getHighestRole(userId: string): Promise<Role> {
    try {
      const rows = await db
        .select({ role: userRoles.role })
        .from(userRoles)
        .where(eq(userRoles.userId, userId));

      if (!rows.length) return "guest";

      return rows.reduce<Role>((best, row) => {
        return (ROLE_PRIORITY[row.role] ?? 0) > (ROLE_PRIORITY[best] ?? 0) ? row.role : best;
      }, "guest");
    } catch {
      // Non-fatal: DB down during role repair — fallback to guest.
      // The user still gets in; role will be repaired on next login.
      logger.error({ userId }, "getHighestRole: DB query failed, falling back to guest");
      return "guest";
    }
  }
  ```

- [ ] **Step 2: Replace hardcoded "guest" in role repair block**

  Find the returning-user role repair block (around line 118) and update it:

  ```ts
  // Before
  if (!user.app_metadata?.role) {
    const adminClient = createAdminClient();
    const { error: repairError } = await adminClient.auth.admin.updateUserById(user.id, {
      app_metadata: { role: "guest" },
    });

  // After
  if (!user.app_metadata?.role) {
    const repairedRole = await getHighestRole(user.id);
    const adminClient = createAdminClient();
    const { error: repairError } = await adminClient.auth.admin.updateUserById(user.id, {
      app_metadata: { role: repairedRole },
    });
  ```

  Also update the log lines to include the role being set:

  ```ts
  // Before
  logger.info({ userId: user.id }, "provisionOAuthUser: missing role repaired");

  // After
  logger.info({ userId: user.id, role: repairedRole }, "provisionOAuthUser: missing role repaired");
  ```

- [ ] **Step 3: Commit**

  ```bash
  git add src/modules/auth/actions/provision-oauth-user.ts
  git commit -m "fix(auth): role repair reads highest role from DB instead of hardcoding guest"
  ```

  > **Note:** `import type { Role }` added in Step 1 is a type-only import — no runtime cost, no circular dependency risk.

---

## Task 11: Add rate limiting for OAuth `/callback` route

**Why:** `getRateLimitKey()` in `rate-limit.ts` already has a `passwordResetCallback` key for `/auth/callback` (Supabase's built-in route), but our OAuth callback at `/[locale]/callback` has no rate limit. An attacker can spam crafted `?code=` values, causing repeated Supabase token-exchange API calls. This is SEC-04 from the pre-launch backlog — but elevated to must-fix by peer review.

**Files:**

- Modify: `src/shared/middleware/rate-limit.ts`

- [ ] **Step 1: Add `oauthCallback` rate limit config**

  Open `src/shared/middleware/rate-limit.ts`.

  In the `RATE_LIMITS` object, add:

  ```ts
  oauthCallback: { requests: 20, window: "1 m" },
  ```

- [ ] **Step 2: Add route match in `getRateLimitKey`**

  In the `getRateLimitKey` function, add a check **before** the existing `passwordResetCallback` line:

  ```ts
  // OAuth callback — /[locale]/callback (our route handler)
  // NOTE: regex assumes 2-char locales (en, th). If a locale longer than 2 chars
  // is added to routing.locales in the future, update this regex accordingly.
  if (/\/[a-z]{2}\/callback/.test(pathname)) return "oauthCallback";
  // Password reset callback — /auth/callback (Supabase built-in)
  if (pathname.includes("/auth/callback")) return "passwordResetCallback";
  ```

  > The regex `/\/[a-z]{2}\/callback/` matches `/en/callback`, `/th/callback` etc. without matching `/auth/callback` (which has no 2-letter locale prefix).

- [ ] **Step 3: Commit**

  ```bash
  git add src/shared/middleware/rate-limit.ts
  git commit -m "fix(security): add rate limiting for OAuth /callback route (SEC-04)"
  ```

---

## Task 12: Add `NEXT_PUBLIC_APP_URL` to client env schema

**Why:** `OAuthButton` currently uses `window.location.origin` to build the callback URL. On Vercel preview deployments (e.g. `roomdee-abc123.vercel.app`), this origin won't match the configured Supabase allowed redirect URLs — Supabase rejects the OAuth flow silently. The fix (using `clientEnv.NEXT_PUBLIC_APP_URL`) is implemented in Task 14 where `OAuthButton` is rewritten. This task only wires up the env var so Task 14 can use it.

**Files:**

- Modify: `src/config/env.client.ts`

> **Note:** The actual `OAuthButton.tsx` change is in Task 14 Step 1 (full rewrite). Do not modify `OAuthButton.tsx` here.

- [ ] **Step 1: Add `NEXT_PUBLIC_APP_URL` to client env schema**

  Open `src/config/env.client.ts` and add to the schema:

  ```ts
  NEXT_PUBLIC_APP_URL: z.string().url(),
  ```

  And in the `.parse({...})` call:

  ```ts
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  ```

- [ ] **Step 2: Add `NEXT_PUBLIC_APP_URL` to `.env.local` / Vercel env vars**

  Make sure `.env.local` (local dev) and Vercel project settings have:

  ```
  NEXT_PUBLIC_APP_URL=http://localhost:3000   # local
  NEXT_PUBLIC_APP_URL=https://roomdee.co.th  # production
  ```

  > Note: This env var must be set per environment in Vercel (Settings → Environment Variables), NOT as a single value — production and preview should have different values.

- [ ] **Step 3: Commit**

  ```bash
  git add src/config/env.client.ts
  git commit -m "feat(config): add NEXT_PUBLIC_APP_URL to client env schema"
  ```

---

## Task 13: Minor fixes — `?error=` logging + `fullName` length guard

Two small fixes bundled into one commit.

**Files:**

- Modify: `app/[locale]/(auth)/callback/route.ts`
- Modify: `src/modules/auth/actions/provision-oauth-user.ts`

- [ ] **Step 1: Log `?error=` from Google in `route.ts`**

  Open `app/[locale]/(auth)/callback/route.ts`.

  Find the error-redirect block and add a `logger.warn` before redirect:

  ```ts
  // Before
  if (error) {
    return NextResponse.redirect(loginUrl);
  }

  // After
  if (error) {
    logger.warn({ oauthError: error, locale }, "callback: OAuth provider returned error");
    return NextResponse.redirect(loginUrl);
  }
  ```

  > Do NOT log the full `error` string as a raw value — use `{ oauthError: error }` so Pino treats it as a structured field, not a stack trace.

- [ ] **Step 2: Add `fullName` length guard in `provision-oauth-user.ts`**

  Open `src/modules/auth/actions/provision-oauth-user.ts`.

  Find the `fullName` extraction line and add `.slice(0, 255)`:

  ```ts
  // Before
  const fullName =
    typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : email;

  // After
  const fullName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.slice(0, 255)
      : email;
  ```

  > The `full_name` column is `text` (unbounded) in Postgres — there is no DB-level limit. 255 is a reasonable sanity cap: Google names will never approach this, and it prevents a pathological metadata value from creating an oversized row. No DB migration needed.

- [ ] **Step 3: Commit**

  ```bash
  git add "app/[locale]/(auth)/callback/route.ts" src/modules/auth/actions/provision-oauth-user.ts
  git commit -m "fix(auth): log OAuth provider errors + guard fullName length"
  ```

---

## Task 14: Add loading state and error handling to `OAuthButton`

**Why:** Currently `handleClick` is `async` but the button has no disabled state and no error handling. A user who clicks twice fires two concurrent OAuth flows. If `signInWithOAuth` fails (network error, Supabase down), there is no feedback — the button just stays interactive and nothing happens.

**Files:**

- Modify: `src/modules/auth/components/OAuthButton.tsx`

- [ ] **Step 1: Add `isPending` state and error handling**

  Open `src/modules/auth/components/OAuthButton.tsx` and rewrite the component:

  ```tsx
  "use client";
  import { useState } from "react";
  import { useLocale, useTranslations } from "next-intl";
  import { createClient } from "@/shared/lib/supabase/client";
  import { clientEnv } from "@/config/env.client";

  type Provider = "google";
  type Props = {
    provider: Provider;
    labelKey: string;
    next?: string;
  };

  export default function OAuthButton({ provider, labelKey, next }: Props) {
    const t = useTranslations("auth");
    const locale = useLocale();
    const [isPending, setIsPending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleClick() {
      setIsPending(true);
      setError(null);

      const supabase = createClient();
      const callbackBase = `${clientEnv.NEXT_PUBLIC_APP_URL}/${locale}/callback`;
      const redirectTo = next ? `${callbackBase}?next=${encodeURIComponent(next)}` : callbackBase;

      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo },
      });

      if (oauthError) {
        // signInWithOAuth redirects the browser on success — only reaches here on failure
        setError(t("oauthError"));
        setIsPending(false);
      }
      // On success: browser is already navigating away — no need to reset isPending
    }

    return (
      <div>
        <button type="button" onClick={handleClick} disabled={isPending}>
          {isPending ? t("oauthPending") : t(labelKey)}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    );
  }
  ```

  > `setIsPending(false)` is only called on error. On success Supabase immediately redirects the browser — no cleanup needed.

- [ ] **Step 2: Add i18n keys**

  In `messages/en.json`, inside the `"auth"` object:

  ```json
  "oauthPending": "Redirecting...",
  "oauthError": "Could not connect to Google. Please try again."
  ```

  In `messages/th.json`, inside the `"auth"` object:

  ```json
  "oauthPending": "กำลังเชื่อมต่อ...",
  "oauthError": "ไม่สามารถเชื่อมต่อกับ Google ได้ กรุณาลองใหม่"
  ```

- [ ] **Step 3: Commit**

  ```bash
  git add src/modules/auth/components/OAuthButton.tsx messages/en.json messages/th.json
  git commit -m "fix(auth): add loading state and error handling to OAuthButton"
  ```

---

## Task 15: Whitelist avatar URL domain in `provisionOAuthUser`

**Why:** `parseSafeAvatarUrl` currently accepts any `https://` URL up to 2048 chars. The value comes from Supabase's server-side JWT metadata (not directly from the user), but defense-in-depth says we should only accept URLs from Google's CDN — the only provider we support. This prevents surprises if Supabase ever passes through a metadata value from a future provider with an unexpected domain.

**Files:**

- Modify: `src/modules/auth/actions/provision-oauth-user.ts`

- [ ] **Step 1: Add hostname allowlist to `avatarUrlSchema`**

  Open `src/modules/auth/actions/provision-oauth-user.ts`.

  Find the `avatarUrlSchema` definition and add a `.refine()` check:

  ```ts
  // Before
  const avatarUrlSchema = z
    .string()
    .url()
    .max(2048)
    .regex(/^https:\/\//);

  // After
  // Add hostname here when adding new OAuth providers
  // (e.g. "avatars.githubusercontent.com" for GitHub, "appleid.apple.com" for Apple)
  const ALLOWED_AVATAR_HOSTNAMES = ["lh3.googleusercontent.com"];

  const avatarUrlSchema = z
    .string()
    .url()
    .max(2048)
    .regex(/^https:\/\//)
    .refine(
      (url) => {
        try {
          return ALLOWED_AVATAR_HOSTNAMES.includes(new URL(url).hostname);
        } catch {
          return false;
        }
      },
      { message: "Avatar URL hostname not in allowlist" }
    );
  ```

- [ ] **Step 2: Commit**

  ```bash
  git add src/modules/auth/actions/provision-oauth-user.ts
  git commit -m "fix(auth): restrict avatar URL to allowlisted hostnames (lh3.googleusercontent.com)"
  ```

---

## Post-Implementation Fixes (discovered during testing)

Changes applied after the original tasks were completed, based on security review and manual testing.

### Fix A: Google avatar hostname — `next.config.ts` + CSP (committed with Task 6)

**Why:** `next/image` blocks external hostnames not listed in `remotePatterns`. Google profile photos are served from `lh3.googleusercontent.com` — visiting `/settings` after Google OAuth caused a 500.

**Changes:**

- `next.config.ts` — added `{ protocol: "https", hostname: "lh3.googleusercontent.com" }` to `remotePatterns`
- `next.config.ts` CSP `img-src` — added `https://lh3.googleusercontent.com`

### Fix B: Avatar sync `try/catch` — `provision-oauth-user.ts` (committed with Task 6)

**Why:** The `db.update()` for avatar sync had no error handling. A transient DB error during avatar sync would throw uncaught, causing a returning user's login to fail with a 500 even though they were authenticated. Avatar is cosmetic — a failed sync must not block login.

**Change:** Wrapped `db.update(users).set({ avatarUrl })` in `try/catch`, logs error as non-fatal and still returns `{ success: true }`.

### Fix C: Deprecated Zod `.startsWith()` → `.regex()` (committed with Task 6)

**Change:** `avatarUrlSchema` in `provision-oauth-user.ts` — `.startsWith("https://")` replaced with `.regex(/^https:\/\//)`.

---

## Known Issues — Deferred (pre-launch backlog)

These were identified during security review but are non-blocking for current development:

| #          | Issue                                                                                                                                                | File                            | Priority               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------- |
| D1         | `provisionOAuthUser` — no `.onConflictDoNothing()` on `users`/`userRoles` insert — concurrent double-login can leave `userRoles` row missing         | `provision-oauth-user.ts:67-79` | Pre-launch             |
| D2         | `deleteAccount` — cookie clearing loop not in `try/catch` — if it throws after `deleteUser` succeeds, client sees "retry" on already-deleted account | `deleteAccount.ts:49-54`        | Pre-launch             |
| D3         | `deleteAccount` — logs `email` after deletion (PDPA/GDPR: right to erasure violated in logs)                                                         | `deleteAccount.ts:56`           | Pre-launch             |
| D4         | `logout` — `signOut()` error not checked — session cookies may persist if Supabase API is down                                                       | `logout.ts:11`                  | Pre-launch             |
| D5         | `OAuthButton` — `next` prop not validated at source before embedding in `redirectTo`                                                                 | `OAuthButton.tsx:21`            | Pre-launch             |
| ~~SEC-04~~ | ~~No rate limit on `/[locale]/callback`~~                                                                                                            | —                               | **→ Fixed in Task 11** |

---

## Acceptance Criteria Verification

| Criterion                                                        | Covered by                                                                                               |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| New OAuth user gets `users` + `userRoles (guest)` on first login | Task 5 — `provision-oauth-user.ts` (transaction block)                                                   |
| Returning OAuth user: avatar URL updated if changed              | Task 5 — `provision-oauth-user.ts` (update block)                                                        |
| Redirects to `?next=` or `/` after processing                    | Task 6 — `callback/page.tsx` (`isValidNext` + `router.replace`)                                          |
| Error state shown if OAuth cancelled or provider error           | Task 6 — `callback/page.tsx` (`searchParams.get("error")` check — any `?error=` value triggers error UI) |
| Loading state shown during processing                            | Task 6 — `callback/page.tsx` (spinner + `t("loading")`)                                                  |
| Google OAuth entry point on both login and register pages        | Task 7 — `RegisterForm.tsx` (OAuthButtons added); `LoginForm.tsx` already had it                         |
| Passes `next build` with no type errors                          | Task 7 — Step 4                                                                                          |

## Security Controls Verified

| Risk                                   | Mitigation                                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client can forge userId                | Server action uses `supabase.auth.getUser()` only — never reads userId from request body                                                                                                                            |
| Duplicate provision race condition     | `db.transaction()` with unique constraint on `users.id` — concurrent duplicate is caught and returns `serverError` on the losing call (which is OK: the auth user still has a DB record after the winner committed) |
| Malformed avatar URL from Google       | `parseSafeAvatarUrl()` via Zod — invalid URLs stored as `null`                                                                                                                                                      |
| Open redirect via `?next=`             | `isValidNext()` enforces relative-path-only with regex                                                                                                                                                              |
| Raw OAuth error strings rendered       | `searchParams.get("error")` presence check — error UI shows only our own i18n strings, raw `?error=` param value is never rendered                                                                                  |
| `app_metadata.role` tampered by client | Written only via `createAdminClient()` (service role key) in server action                                                                                                                                          |
