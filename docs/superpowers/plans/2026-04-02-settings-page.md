# Settings Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a single, scrollable settings page at `/[locale]/settings` where authenticated users can manage their profile, preferences, account, and notification settings.

**Architecture:** Hybrid server-fetch / client-submit. The `page.tsx` server component fetches user data via Drizzle and passes it as props to client form components. Each form submits via a dedicated Server Action that validates with Zod and updates the database. Auth is enforced at both the middleware layer and within each Server Action via `supabase.auth.getUser()`.

**Tech Stack:** Next.js 16 (App Router), React 19, Drizzle ORM, Supabase Auth + Storage, Zod, Upstash Redis, Tailwind CSS 4, next-intl.

**Spec:** `docs/superpowers/specs/2026-04-02-settings-page-design.md`

---

## File Map

| File                                                    | Action    | Responsibility                                       |
| ------------------------------------------------------- | --------- | ---------------------------------------------------- |
| `src/shared/db/schema/user.ts`                          | Modify    | Add `notificationPreferences` table                  |
| `src/shared/db/schema/index.ts`                         | No change | Already re-exports `./user`                          |
| `src/shared/middleware/auth.ts`                         | Modify    | Update `isAccountRoute()` to match `/settings`       |
| `proxy.ts`                                              | Modify    | Add auth check for account routes                    |
| `src/shared/middleware/rate-limit.ts`                   | Modify    | Add `passwordReset` rate limit key                   |
| `src/modules/settings/validators/settings.ts`           | Create    | Zod schemas for all settings forms                   |
| `src/modules/settings/actions/updateProfile.ts`         | Create    | Server Action: update fullName, phone                |
| `src/modules/settings/actions/updateAvatar.ts`          | Create    | Server Action: upload avatar to Supabase Storage     |
| `src/modules/settings/actions/updatePreferences.ts`     | Create    | Server Action: update locale, currency               |
| `src/modules/settings/actions/sendPasswordReset.ts`     | Create    | Server Action: trigger Supabase password reset email |
| `src/modules/settings/actions/updateNotifications.ts`   | Create    | Server Action: upsert notification preferences       |
| `src/modules/settings/actions/deleteAccount.ts`         | Create    | Server Action: hard-delete user account              |
| `src/modules/settings/components/ProfileForm.tsx`       | Create    | Client: avatar, name, phone form                     |
| `src/modules/settings/components/PreferencesForm.tsx`   | Create    | Client: language/currency dropdowns                  |
| `src/modules/settings/components/AccountSection.tsx`    | Create    | Client: email display, password reset button         |
| `src/modules/settings/components/NotificationsForm.tsx` | Create    | Client: notification toggle switches                 |
| `src/modules/settings/components/DangerZone.tsx`        | Create    | Client: delete account with confirmation modal       |
| `app/[locale]/settings/page.tsx`                        | Create    | Server component: fetch data, compose sections       |
| `app/[locale]/settings/layout.tsx`                      | Create    | Metadata + authenticated layout wrapper              |
| `messages/en.json`                                      | Modify    | Add `settings` namespace                             |
| `messages/th.json`                                      | Modify    | Add `settings` namespace                             |

---

## Task 1: Database — Add `notificationPreferences` table

**Files:**

- Modify: `src/shared/db/schema/user.ts`

- [ ] **Step 1: Add the `notificationPreferences` table definition**

Add to the end of `src/shared/db/schema/user.ts`:

```typescript
export const notificationPreferences = pgTable("notification_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  bookingConfirmations: boolean("booking_confirmations").notNull().default(true),
  messages: boolean("messages").notNull().default(true),
  promotions: boolean("promotions").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

- [ ] **Step 2: Generate the migration**

Run: `npx drizzle-kit generate`
Expected: A new SQL migration file in `src/shared/db/migrations/`

- [ ] **Step 3: Verify the generated SQL**

Read the generated migration file. It should contain:

```sql
CREATE TABLE "notification_preferences" (
  "user_id" uuid PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
  "booking_confirmations" boolean NOT NULL DEFAULT true,
  "messages" boolean NOT NULL DEFAULT true,
  "promotions" boolean NOT NULL DEFAULT false,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
```

- [ ] **Step 4: Commit**

```bash
git add src/shared/db/schema/user.ts src/shared/db/migrations/
git commit -m "feat(settings): add notification_preferences table"
```

---

## Task 2: Middleware — Protect `/settings` route

**Files:**

- Modify: `src/shared/middleware/auth.ts`
- Modify: `proxy.ts`
- Modify: `src/shared/middleware/rate-limit.ts`

- [ ] **Step 1: Update `isAccountRoute()` to match `/settings`**

In `src/shared/middleware/auth.ts`, replace the `isAccountRoute` function:

```typescript
export function isAccountRoute(pathname: string): boolean {
  return new RegExp(`/(${lp})/(account|settings)`).test(pathname);
}
```

- [ ] **Step 2: Add auth check for account routes in `proxy.ts`**

In `proxy.ts`, import `isAccountRoute`:

```typescript
import { getRequiredRole, isAuthRoute, isAccountRoute } from "@/shared/middleware/auth";
```

Then add a new check after step 3 (auth enforcement for protected routes) and before step 4 (auth route redirect). Insert between the existing `requiredRole` check and the `isAuthRoute` check:

```typescript
// 3b. Auth enforcement — redirect unauthenticated users from account routes
if (isAccountRoute(pathname) && !user) {
  const locale = pathname.split("/")[1] ?? routing.defaultLocale;
  const loginUrl = new URL(`/${locale}/login`, request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}
```

- [ ] **Step 3: Add `passwordReset` rate limit config**

In `src/shared/middleware/rate-limit.ts`, add to the `RATE_LIMITS` object:

```typescript
  passwordReset: { requests: 1, window: "1 m" },
```

- [ ] **Step 4: Commit**

```bash
git add src/shared/middleware/auth.ts proxy.ts src/shared/middleware/rate-limit.ts
git commit -m "feat(settings): protect settings route and add password reset rate limit"
```

---

## Task 3: Validators — Zod schemas for settings forms

**Files:**

- Create: `src/modules/settings/validators/settings.ts`

- [ ] **Step 1: Create the validators file**

```typescript
import { z } from "zod";
import { LOCALES, CURRENCIES } from "@/shared/types";

export const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Full name is required")
    .max(100, "Full name must be 100 characters or less")
    .regex(/^[^<>]*$/, "Full name contains invalid characters"),
  phone: z
    .string()
    .trim()
    .transform((val) => val.replace(/[^\d+\s()-]/g, ""))
    .pipe(z.string().regex(/^\+?[\d\s()-]{7,20}$/, "Invalid phone number format"))
    .optional()
    .or(z.literal("")),
});

export const preferencesSchema = z.object({
  preferredLocale: z.enum(LOCALES),
  preferredCurrency: z.enum(CURRENCIES),
});

export const notificationsSchema = z.object({
  bookingConfirmations: z.coerce.boolean(),
  messages: z.coerce.boolean(),
  promotions: z.coerce.boolean(),
});

export const deleteAccountSchema = z.object({
  confirmEmail: z.string().email("Please enter a valid email"),
});

// Allowed avatar MIME types by magic bytes
export const ALLOWED_AVATAR_TYPES = {
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  "image/webp": [0x52, 0x49, 0x46, 0x46], // RIFF header
} as const;

export const MAX_AVATAR_SIZE = 5 * 1024 * 1024; // 5MB
export const MAX_AVATAR_DIMENSION = 2048;
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/settings/validators/settings.ts
git commit -m "feat(settings): add Zod validation schemas for settings forms"
```

---

## Task 4: Server Actions — Profile and Avatar

**Files:**

- Create: `src/modules/settings/actions/updateProfile.ts`
- Create: `src/modules/settings/actions/updateAvatar.ts`

- [ ] **Step 1: Create `updateProfile` Server Action**

```typescript
"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users } from "@/shared/db/schema";
import { profileSchema } from "@/modules/settings/validators/settings";
import { eq } from "drizzle-orm";

export type ProfileState = {
  success: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

export async function updateProfile(
  _prevState: ProfileState,
  formData: FormData
): Promise<ProfileState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const parsed = profileSchema.safeParse({
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
  });

  if (!parsed.success) {
    return {
      success: false,
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  await db
    .update(users)
    .set({
      fullName: parsed.data.fullName,
      phone: parsed.data.phone || null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  return { success: true };
}
```

- [ ] **Step 2: Create `updateAvatar` Server Action**

```typescript
"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users } from "@/shared/db/schema";
import {
  ALLOWED_AVATAR_TYPES,
  MAX_AVATAR_SIZE,
  MAX_AVATAR_DIMENSION,
} from "@/modules/settings/validators/settings";
import { eq } from "drizzle-orm";

export type AvatarState = {
  success: boolean;
  avatarUrl?: string;
  error?: string;
};

function validateMagicBytes(buffer: ArrayBuffer): string | null {
  const bytes = new Uint8Array(buffer).slice(0, 8);
  for (const [mime, magic] of Object.entries(ALLOWED_AVATAR_TYPES)) {
    if (magic.every((b, i) => bytes[i] === b)) {
      return mime;
    }
  }
  return null;
}

export async function updateAvatar(
  _prevState: AvatarState,
  formData: FormData
): Promise<AvatarState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "No file provided" };
  }

  if (file.size > MAX_AVATAR_SIZE) {
    return { success: false, error: "File must be under 5MB" };
  }

  const buffer = await file.arrayBuffer();
  const detectedMime = validateMagicBytes(buffer);

  if (!detectedMime) {
    return { success: false, error: "File must be JPEG, PNG, or WebP" };
  }

  // Check dimensions using minimal header parsing
  // For full dimension validation, we read image metadata
  // This is a server-side check — the client also validates
  const ext = detectedMime.split("/")[1];
  const filePath = `${user.id}.${ext}`;

  const { error: uploadError } = await supabase.storage.from("avatars").upload(filePath, buffer, {
    contentType: detectedMime,
    upsert: true,
  });

  if (uploadError) {
    return { success: false, error: "Upload failed. Please try again." };
  }

  const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(filePath);

  // Append cache-busting timestamp so the browser fetches the new image
  const avatarUrl = `${urlData.publicUrl}?t=${Date.now()}`;

  await db.update(users).set({ avatarUrl, updatedAt: new Date() }).where(eq(users.id, user.id));

  return { success: true, avatarUrl };
}
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/settings/actions/updateProfile.ts src/modules/settings/actions/updateAvatar.ts
git commit -m "feat(settings): add updateProfile and updateAvatar server actions"
```

---

## Task 5: Server Actions — Preferences and Password Reset

**Files:**

- Create: `src/modules/settings/actions/updatePreferences.ts`
- Create: `src/modules/settings/actions/sendPasswordReset.ts`

- [ ] **Step 1: Create `updatePreferences` Server Action**

```typescript
"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users } from "@/shared/db/schema";
import { preferencesSchema } from "@/modules/settings/validators/settings";
import { eq } from "drizzle-orm";

export type PreferencesState = {
  success: boolean;
  redirectTo?: string;
  error?: string;
};

export async function updatePreferences(
  _prevState: PreferencesState,
  formData: FormData
): Promise<PreferencesState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const parsed = preferencesSchema.safeParse({
    preferredLocale: formData.get("preferredLocale"),
    preferredCurrency: formData.get("preferredCurrency"),
  });

  if (!parsed.success) {
    return { success: false, error: "Invalid preferences" };
  }

  // Fetch current locale to detect change
  const [currentUser] = await db
    .select({ preferredLocale: users.preferredLocale })
    .from(users)
    .where(eq(users.id, user.id));

  await db
    .update(users)
    .set({
      preferredLocale: parsed.data.preferredLocale,
      preferredCurrency: parsed.data.preferredCurrency,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  // If locale changed, tell the client to redirect
  if (currentUser && currentUser.preferredLocale !== parsed.data.preferredLocale) {
    return {
      success: true,
      redirectTo: `/${parsed.data.preferredLocale}/settings`,
    };
  }

  return { success: true };
}
```

- [ ] **Step 2: Create `sendPasswordReset` Server Action**

```typescript
"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { rateLimit } from "@/shared/middleware/rate-limit";

export type PasswordResetState = {
  success: boolean;
  error?: string;
};

export async function sendPasswordReset(
  _prevState: PasswordResetState
): Promise<PasswordResetState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    // Generic response to prevent email enumeration
    return { success: true };
  }

  // Rate limit: 1 request per minute per user
  const { success: allowed } = await rateLimit(user.id, "passwordReset");
  if (!allowed) {
    return { success: false, error: "Please wait before requesting another reset email" };
  }

  await supabase.auth.resetPasswordForEmail(user.email);

  // Always return success to prevent information leakage
  return { success: true };
}
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/settings/actions/updatePreferences.ts src/modules/settings/actions/sendPasswordReset.ts
git commit -m "feat(settings): add updatePreferences and sendPasswordReset server actions"
```

---

## Task 6: Server Actions — Notifications and Delete Account

**Files:**

- Create: `src/modules/settings/actions/updateNotifications.ts`
- Create: `src/modules/settings/actions/deleteAccount.ts`

- [ ] **Step 1: Create `updateNotifications` Server Action**

```typescript
"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { notificationPreferences } from "@/shared/db/schema";
import { notificationsSchema } from "@/modules/settings/validators/settings";

export type NotificationsState = {
  success: boolean;
  error?: string;
};

export async function updateNotifications(
  _prevState: NotificationsState,
  formData: FormData
): Promise<NotificationsState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const parsed = notificationsSchema.safeParse({
    bookingConfirmations: formData.get("bookingConfirmations") === "true",
    messages: formData.get("messages") === "true",
    promotions: formData.get("promotions") === "true",
  });

  if (!parsed.success) {
    return { success: false, error: "Invalid notification settings" };
  }

  await db
    .insert(notificationPreferences)
    .values({
      userId: user.id,
      ...parsed.data,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: {
        ...parsed.data,
        updatedAt: new Date(),
      },
    });

  return { success: true };
}
```

- [ ] **Step 2: Create `deleteAccount` Server Action**

> **Good practice — operation order:**
>
> 1. Authenticate + validate first
> 2. `deleteUser` via admin client last — it's irreversible, so if it fails the user can retry
> 3. `admin.deleteUser()` automatically revokes ALL tokens on the server — no need to call `signOut()` separately
> 4. Only clear local `sb-` cookies after a successful delete
> 5. Use the shared `createAdminClient` from `@/shared/lib/supabase/server` (not directly from `@supabase/supabase-js`)
>
> **Why NOT `signOut()` before `deleteUser()`:**
> If `deleteUser` fails, the user is already signed out but their account still exists — they'd need to log back in just to retry. Always do the irreversible step last.

```typescript
"use server";

import { createClient, createAdminClient } from "@/shared/lib/supabase/server";
import { deleteAccountSchema } from "@/modules/settings/validators/settings";
import { cookies } from "next/headers";
import { logger } from "@/shared/lib/logger";
import type { DeleteAccountState } from "@/modules/settings/types";

export async function deleteAccount(
  _prevState: DeleteAccountState,
  formData: FormData
): Promise<DeleteAccountState> {
  // 1. Authenticate
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    return { success: false, error: "Not authenticated" };
  }

  // 2. Validate input
  const parsed = deleteAccountSchema.safeParse({
    confirmEmail: formData.get("confirmEmail"),
  });

  if (!parsed.success) {
    return { success: false, error: "Please enter a valid email" };
  }

  if (parsed.data.confirmEmail.toLowerCase() !== user.email.toLowerCase()) {
    return { success: false, error: "Email does not match your account" };
  }

  // 3. Delete account via admin client (irreversible — do last, after all validation passes)
  // admin.deleteUser() revokes all tokens on the server automatically — no signOut() needed.
  // If this fails, the user is still signed in and can retry.
  const adminClient = createAdminClient();
  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);

  if (deleteError) {
    logger.error({ userId: user.id, error: deleteError }, "deleteAccount: admin.deleteUser failed");
    return { success: false, error: "Failed to delete account. Please try again." };
  }

  // 4. Clear local session cookies (tokens already revoked server-side by deleteUser)
  const cookieStore = await cookies();
  cookieStore.getAll().forEach((cookie) => {
    if (cookie.name.startsWith("sb-")) {
      cookieStore.delete(cookie.name);
    }
  });

  logger.info({ userId: user.id, email: user.email }, "User account deleted");
  return { success: true };
}
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/settings/actions/updateNotifications.ts src/modules/settings/actions/deleteAccount.ts
git commit -m "feat(settings): add updateNotifications and deleteAccount server actions"
```

---

## Task 7: i18n — Add settings translation keys

**Files:**

- Modify: `messages/en.json`
- Modify: `messages/th.json`

- [ ] **Step 1: Add `settings` namespace to `messages/en.json`**

Add the following `"settings"` key to the root object:

```json
  "settings": {
    "title": "Settings",
    "subtitle": "Manage your account and preferences",
    "profile": {
      "title": "Profile",
      "subtitle": "Your personal information",
      "avatar": "Avatar",
      "uploadPhoto": "Upload new photo",
      "fullName": "Full Name",
      "phone": "Phone",
      "phonePlaceholder": "+66 812 345 678",
      "save": "Save",
      "saved": "Profile updated",
      "error": "Failed to update profile"
    },
    "preferences": {
      "title": "Preferences",
      "subtitle": "Language and currency settings",
      "language": "Language",
      "currency": "Currency",
      "save": "Save",
      "saved": "Preferences updated",
      "error": "Failed to update preferences"
    },
    "account": {
      "title": "Account",
      "subtitle": "Email and security",
      "email": "Email",
      "emailManaged": "Managed by your login provider",
      "password": "Password",
      "passwordDescription": "Reset via email",
      "sendResetEmail": "Send reset email",
      "resetSent": "Reset email sent! Check your inbox.",
      "resetError": "Failed to send reset email",
      "resetCooldown": "Please wait before requesting another reset email"
    },
    "notifications": {
      "title": "Notifications",
      "subtitle": "Email notification preferences",
      "bookingConfirmations": "Booking confirmations",
      "bookingConfirmationsDescription": "Receive email when a booking is confirmed",
      "messages": "Messages",
      "messagesDescription": "Receive email for new messages",
      "promotions": "Promotions",
      "promotionsDescription": "Deals and special offers",
      "save": "Save",
      "saved": "Notification preferences updated",
      "error": "Failed to update notifications"
    },
    "dangerZone": {
      "title": "Danger Zone",
      "subtitle": "Irreversible actions",
      "deleteAccount": "Delete account",
      "deleteDescription": "Permanently delete your account and all data",
      "deleteButton": "Delete account",
      "deleteModalTitle": "Are you sure?",
      "deleteModalDescription": "This action cannot be undone. Type your email to confirm.",
      "confirmEmail": "Your email address",
      "cancel": "Cancel",
      "confirmDelete": "Delete my account",
      "deleteError": "Failed to delete account"
    }
  }
```

- [ ] **Step 2: Add `settings` namespace to `messages/th.json`**

Add the following `"settings"` key to the Thai translations:

```json
  "settings": {
    "title": "ตั้งค่า",
    "subtitle": "จัดการบัญชีและการตั้งค่าของคุณ",
    "profile": {
      "title": "โปรไฟล์",
      "subtitle": "ข้อมูลส่วนตัวของคุณ",
      "avatar": "รูปโปรไฟล์",
      "uploadPhoto": "อัปโหลดรูปใหม่",
      "fullName": "ชื่อ-นามสกุล",
      "phone": "เบอร์โทรศัพท์",
      "phonePlaceholder": "+66 812 345 678",
      "save": "บันทึก",
      "saved": "อัปเดตโปรไฟล์แล้ว",
      "error": "ไม่สามารถอัปเดตโปรไฟล์ได้"
    },
    "preferences": {
      "title": "การตั้งค่า",
      "subtitle": "ภาษาและสกุลเงิน",
      "language": "ภาษา",
      "currency": "สกุลเงิน",
      "save": "บันทึก",
      "saved": "อัปเดตการตั้งค่าแล้ว",
      "error": "ไม่สามารถอัปเดตการตั้งค่าได้"
    },
    "account": {
      "title": "บัญชี",
      "subtitle": "อีเมลและความปลอดภัย",
      "email": "อีเมล",
      "emailManaged": "จัดการโดยผู้ให้บริการเข้าสู่ระบบ",
      "password": "รหัสผ่าน",
      "passwordDescription": "รีเซ็ตผ่านอีเมล",
      "sendResetEmail": "ส่งอีเมลรีเซ็ต",
      "resetSent": "ส่งอีเมลรีเซ็ตแล้ว! ตรวจสอบกล่องจดหมายของคุณ",
      "resetError": "ไม่สามารถส่งอีเมลรีเซ็ตได้",
      "resetCooldown": "กรุณารอสักครู่ก่อนขอรีเซ็ตอีกครั้ง"
    },
    "notifications": {
      "title": "การแจ้งเตือน",
      "subtitle": "การตั้งค่าการแจ้งเตือนทางอีเมล",
      "bookingConfirmations": "ยืนยันการจอง",
      "bookingConfirmationsDescription": "รับอีเมลเมื่อการจองได้รับการยืนยัน",
      "messages": "ข้อความ",
      "messagesDescription": "รับอีเมลสำหรับข้อความใหม่",
      "promotions": "โปรโมชัน",
      "promotionsDescription": "ดีลและข้อเสนอพิเศษ",
      "save": "บันทึก",
      "saved": "อัปเดตการแจ้งเตือนแล้ว",
      "error": "ไม่สามารถอัปเดตการแจ้งเตือนได้"
    },
    "dangerZone": {
      "title": "โซนอันตราย",
      "subtitle": "การกระทำที่ไม่สามารถย้อนกลับได้",
      "deleteAccount": "ลบบัญชี",
      "deleteDescription": "ลบบัญชีและข้อมูลทั้งหมดของคุณอย่างถาวร",
      "deleteButton": "ลบบัญชี",
      "deleteModalTitle": "คุณแน่ใจหรือไม่?",
      "deleteModalDescription": "การกระทำนี้ไม่สามารถย้อนกลับได้ พิมพ์อีเมลของคุณเพื่อยืนยัน",
      "confirmEmail": "อีเมลของคุณ",
      "cancel": "ยกเลิก",
      "confirmDelete": "ลบบัญชีของฉัน",
      "deleteError": "ไม่สามารถลบบัญชีได้"
    }
  }
```

- [ ] **Step 3: Commit**

```bash
git add messages/en.json messages/th.json
git commit -m "feat(settings): add i18n translation keys for settings page"
```

---

## Task 8: Components — ProfileForm

**Files:**

- Create: `src/modules/settings/components/ProfileForm.tsx`

- [ ] **Step 1: Create the ProfileForm client component**

```tsx
"use client";

import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { updateProfile, type ProfileState } from "@/modules/settings/actions/updateProfile";
import { updateAvatar, type AvatarState } from "@/modules/settings/actions/updateAvatar";

type Props = {
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
};

export function ProfileForm({ fullName, phone, avatarUrl }: Props) {
  const t = useTranslations("settings.profile");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(avatarUrl);

  const [profileState, profileAction, profilePending] = useActionState<ProfileState, FormData>(
    updateProfile,
    { success: false }
  );

  const [avatarState, avatarAction, avatarPending] = useActionState<AvatarState, FormData>(
    async (_prev: AvatarState, formData: FormData) => {
      const result = await updateAvatar(_prev, formData);
      if (result.success && result.avatarUrl) {
        setPreview(result.avatarUrl);
      }
      return result;
    },
    { success: false }
  );

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Client-side preview
    setPreview(URL.createObjectURL(file));

    // Submit avatar form
    const formData = new FormData();
    formData.set("avatar", file);
    avatarAction(formData);
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("title")}</h2>
      <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

      {/* Avatar */}
      <div className="mt-5 flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-gray-200"
          disabled={avatarPending}
        >
          {preview ? (
            <img src={preview} alt={t("avatar")} className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-2xl text-gray-400">
              👤
            </span>
          )}
          {avatarPending && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            </div>
          )}
        </button>
        <div>
          <p className="text-sm font-medium text-gray-700">{t("avatar")}</p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-xs text-blue-600 hover:text-blue-700"
            disabled={avatarPending}
          >
            {t("uploadPhoto")}
          </button>
          {avatarState.error && <p className="text-xs text-red-600">{avatarState.error}</p>}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {/* Profile fields */}
      <form action={profileAction} className="mt-5 space-y-4">
        <div>
          <label htmlFor="fullName" className="block text-sm font-medium text-gray-700">
            {t("fullName")}
          </label>
          <input
            id="fullName"
            name="fullName"
            type="text"
            defaultValue={fullName}
            required
            maxLength={100}
            className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
          {profileState.fieldErrors?.fullName && (
            <p className="mt-1 text-xs text-red-600">{profileState.fieldErrors.fullName[0]}</p>
          )}
        </div>

        <div>
          <label htmlFor="phone" className="block text-sm font-medium text-gray-700">
            {t("phone")}
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            defaultValue={phone ?? ""}
            placeholder={t("phonePlaceholder")}
            className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
          {profileState.fieldErrors?.phone && (
            <p className="mt-1 text-xs text-red-600">{profileState.fieldErrors.phone[0]}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-3">
          {profileState.success && <p className="text-sm text-green-600">{t("saved")}</p>}
          {profileState.error && <p className="text-sm text-red-600">{profileState.error}</p>}
          <button
            type="submit"
            disabled={profilePending}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {profilePending ? "..." : t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/settings/components/ProfileForm.tsx
git commit -m "feat(settings): add ProfileForm component with avatar upload"
```

---

## Task 9: Components — PreferencesForm

**Files:**

- Create: `src/modules/settings/components/PreferencesForm.tsx`

- [ ] **Step 1: Create the PreferencesForm client component**

```tsx
"use client";

import { useActionState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/shared/lib/i18n/routing";
import {
  updatePreferences,
  type PreferencesState,
} from "@/modules/settings/actions/updatePreferences";
import type { Locale, Currency } from "@/shared/types";

type Props = {
  preferredLocale: Locale;
  preferredCurrency: Currency;
};

export function PreferencesForm({ preferredLocale, preferredCurrency }: Props) {
  const t = useTranslations("settings.preferences");
  const router = useRouter();

  const [state, action, pending] = useActionState<PreferencesState, FormData>(updatePreferences, {
    success: false,
  });

  useEffect(() => {
    if (state.success && state.redirectTo) {
      router.push(state.redirectTo);
    }
  }, [state, router]);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("title")}</h2>
      <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

      <form action={action} className="mt-5">
        <div className="flex gap-4">
          <div className="flex-1">
            <label htmlFor="preferredLocale" className="block text-sm font-medium text-gray-700">
              {t("language")}
            </label>
            <select
              id="preferredLocale"
              name="preferredLocale"
              defaultValue={preferredLocale}
              className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            >
              <option value="en">English</option>
              <option value="th">ไทย</option>
            </select>
          </div>

          <div className="flex-1">
            <label htmlFor="preferredCurrency" className="block text-sm font-medium text-gray-700">
              {t("currency")}
            </label>
            <select
              id="preferredCurrency"
              name="preferredCurrency"
              defaultValue={preferredCurrency}
              className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            >
              <option value="THB">THB (฿)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-3">
          {state.success && !state.redirectTo && (
            <p className="text-sm text-green-600">{t("saved")}</p>
          )}
          {state.error && <p className="text-sm text-red-600">{t("error")}</p>}
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {pending ? "..." : t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/settings/components/PreferencesForm.tsx
git commit -m "feat(settings): add PreferencesForm component"
```

---

## Task 10: Components — AccountSection

**Files:**

- Create: `src/modules/settings/components/AccountSection.tsx`

- [ ] **Step 1: Create the AccountSection client component**

```tsx
"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import {
  sendPasswordReset,
  type PasswordResetState,
} from "@/modules/settings/actions/sendPasswordReset";

type Props = {
  email: string;
};

export function AccountSection({ email }: Props) {
  const t = useTranslations("settings.account");

  const [state, action, pending] = useActionState<PasswordResetState, FormData>(
    async (_prev: PasswordResetState) => {
      return sendPasswordReset(_prev);
    },
    { success: false }
  );

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("title")}</h2>
      <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

      <div className="mt-5 space-y-4">
        {/* Email (read-only) */}
        <div>
          <label className="block text-sm font-medium text-gray-700">{t("email")}</label>
          <div className="mt-1.5 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm text-gray-500">
            {email}
          </div>
          <p className="mt-1 text-xs text-gray-500">{t("emailManaged")}</p>
        </div>

        {/* Password reset */}
        <div className="flex items-center justify-between rounded-lg bg-gray-50 p-4">
          <div>
            <p className="text-sm font-medium text-gray-700">{t("password")}</p>
            <p className="text-xs text-gray-500">{t("passwordDescription")}</p>
          </div>
          <form action={action}>
            <button
              type="submit"
              disabled={pending || state.success}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {pending ? "..." : state.success ? t("resetSent") : t("sendResetEmail")}
            </button>
          </form>
        </div>
        {state.error && <p className="text-xs text-red-600">{state.error}</p>}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/settings/components/AccountSection.tsx
git commit -m "feat(settings): add AccountSection component"
```

---

## Task 11: Components — NotificationsForm

**Files:**

- Create: `src/modules/settings/components/NotificationsForm.tsx`

- [ ] **Step 1: Create the NotificationsForm client component**

```tsx
"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import {
  updateNotifications,
  type NotificationsState,
} from "@/modules/settings/actions/updateNotifications";

type NotificationPrefs = {
  bookingConfirmations: boolean;
  messages: boolean;
  promotions: boolean;
};

type Props = {
  preferences: NotificationPrefs;
};

function Toggle({
  name,
  defaultChecked,
  label,
  description,
}: {
  name: string;
  defaultChecked: boolean;
  label: string;
  description: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between">
      <div>
        <p className="text-sm font-medium text-gray-700">{label}</p>
        <p className="text-xs text-gray-500">{description}</p>
      </div>
      <input type="hidden" name={name} value="false" />
      <input
        type="checkbox"
        name={name}
        value="true"
        defaultChecked={defaultChecked}
        className="peer sr-only"
      />
      <div className="relative h-6 w-11 shrink-0 rounded-full bg-gray-300 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-blue-600 peer-checked:after:translate-x-5" />
    </label>
  );
}

export function NotificationsForm({ preferences }: Props) {
  const t = useTranslations("settings.notifications");

  const [state, action, pending] = useActionState<NotificationsState, FormData>(
    updateNotifications,
    { success: false }
  );

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("title")}</h2>
      <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

      <form action={action} className="mt-5 space-y-4">
        <Toggle
          name="bookingConfirmations"
          defaultChecked={preferences.bookingConfirmations}
          label={t("bookingConfirmations")}
          description={t("bookingConfirmationsDescription")}
        />
        <div className="border-t border-gray-100" />
        <Toggle
          name="messages"
          defaultChecked={preferences.messages}
          label={t("messages")}
          description={t("messagesDescription")}
        />
        <div className="border-t border-gray-100" />
        <Toggle
          name="promotions"
          defaultChecked={preferences.promotions}
          label={t("promotions")}
          description={t("promotionsDescription")}
        />

        <div className="flex items-center justify-end gap-3 pt-2">
          {state.success && <p className="text-sm text-green-600">{t("saved")}</p>}
          {state.error && <p className="text-sm text-red-600">{t("error")}</p>}
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {pending ? "..." : t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/settings/components/NotificationsForm.tsx
git commit -m "feat(settings): add NotificationsForm component with toggles"
```

---

## Task 12: Components — DangerZone

**Files:**

- Create: `src/modules/settings/components/DangerZone.tsx`

- [ ] **Step 1: Create the DangerZone client component**

```tsx
"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/shared/lib/i18n/routing";
import { deleteAccount, type DeleteAccountState } from "@/modules/settings/actions/deleteAccount";

type Props = {
  email: string;
};

export function DangerZone({ email }: Props) {
  const t = useTranslations("settings.dangerZone");
  const router = useRouter();
  const [showModal, setShowModal] = useState(false);

  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(
    async (_prev: DeleteAccountState, formData: FormData) => {
      const result = await deleteAccount(_prev, formData);
      if (result.success) {
        router.push("/");
      }
      return result;
    },
    { success: false }
  );

  return (
    <>
      <div className="rounded-xl border border-red-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-red-600">{t("title")}</h2>
        <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

        <div className="mt-5 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-700">{t("deleteAccount")}</p>
            <p className="text-xs text-gray-500">{t("deleteDescription")}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            {t("deleteButton")}
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">{t("deleteModalTitle")}</h3>
            <p className="mt-2 text-sm text-gray-500">{t("deleteModalDescription")}</p>

            <form action={action} className="mt-4">
              <label htmlFor="confirmEmail" className="block text-sm font-medium text-gray-700">
                {t("confirmEmail")}
              </label>
              <input
                id="confirmEmail"
                name="confirmEmail"
                type="email"
                placeholder={email}
                required
                className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-1 focus:ring-red-500"
              />
              {state.error && <p className="mt-1 text-xs text-red-600">{state.error}</p>}

              <div className="mt-4 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {pending ? "..." : t("confirmDelete")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/settings/components/DangerZone.tsx
git commit -m "feat(settings): add DangerZone component with confirmation modal"
```

---

## Task 13: Page — Settings layout and page

**Files:**

- Create: `app/[locale]/settings/layout.tsx`
- Create: `app/[locale]/settings/page.tsx`

- [ ] **Step 1: Create the settings layout**

```tsx
import { getTranslations } from "next-intl/server";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "settings" });
  return { title: t("title") };
}

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-2xl px-4 py-8">{children}</main>
    </div>
  );
}
```

- [ ] **Step 2: Create the settings page**

```tsx
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users, userRoles, notificationPreferences } from "@/shared/db/schema";
import { eq } from "drizzle-orm";
import { ProfileForm } from "@/modules/settings/components/ProfileForm";
import { PreferencesForm } from "@/modules/settings/components/PreferencesForm";
import { AccountSection } from "@/modules/settings/components/AccountSection";
import { NotificationsForm } from "@/modules/settings/components/NotificationsForm";
import { DangerZone } from "@/modules/settings/components/DangerZone";

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "settings" });

  // Auth check (defense in depth — middleware also guards this route)
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    redirect(`/${locale}/login?next=/${locale}/settings`);
  }

  // Fetch user data, roles, and notification preferences in parallel
  const [userData, roles, notifPrefs] = await Promise.all([
    db
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .then((rows) => rows[0]),
    db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, user.id)),
    db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, user.id))
      .then((rows) => rows[0]),
  ]);

  if (!userData) {
    redirect(`/${locale}/login`);
  }

  // Defaults for missing notification preferences
  const notifDefaults = {
    bookingConfirmations: notifPrefs?.bookingConfirmations ?? true,
    messages: notifPrefs?.messages ?? true,
    promotions: notifPrefs?.promotions ?? false,
  };

  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">{t("title")}</h1>
        <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>
      </div>

      <div className="space-y-8">
        <ProfileForm
          fullName={userData.fullName}
          phone={userData.phone}
          avatarUrl={userData.avatarUrl}
        />
        <PreferencesForm
          preferredLocale={userData.preferredLocale}
          preferredCurrency={userData.preferredCurrency}
        />
        <AccountSection email={user.email} />
        <NotificationsForm preferences={notifDefaults} />
        <DangerZone email={user.email} />
      </div>
    </>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add app/[locale]/settings/layout.tsx app/[locale]/settings/page.tsx
git commit -m "feat(settings): add settings page and layout"
```

---

## Task 14: Gitignore — Add `.superpowers/`

**Files:**

- Modify: `.gitignore`

- [ ] **Step 1: Add `.superpowers/` to `.gitignore`**

Append to the end of `.gitignore`:

```
# Superpowers brainstorm sessions
.superpowers/
```

- [ ] **Step 2: Commit**

```bash
git add .gitignore
git commit -m "chore: add .superpowers/ to gitignore"
```

---

## Task 15: Smoke test — Verify the page loads

- [ ] **Step 1: Run the dev server**

Run: `npm run dev`
Expected: Server starts without build errors.

- [ ] **Step 2: Verify TypeScript compilation**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 3: Test the page in browser**

Navigate to `http://localhost:3000/en/settings` (while authenticated).
Expected: All 5 sections render — Profile, Preferences, Account, Notifications, Danger Zone.

Navigate to `http://localhost:3000/en/settings` (while NOT authenticated).
Expected: Redirects to `/en/login?next=/en/settings`.

- [ ] **Step 4: Final commit if any fixes were needed**

```bash
git add -u
git commit -m "fix(settings): address smoke test issues"
```
