# Settings Page Design Spec

## Overview

A single, scrollable settings page at `/[locale]/settings` accessible to any authenticated user. The page adapts its visible sections based on the user's role(s). This spec covers the universal sections (all roles); host-only sections will be added in a future iteration.

## Decisions

| Decision        | Choice                               | Rationale                                                                        |
| --------------- | ------------------------------------ | -------------------------------------------------------------------------------- |
| Target roles    | All roles (adaptive page)            | One route, shows/hides sections per role. Avoids duplication.                    |
| Scope           | Universal sections only              | Profile, Preferences, Account, Notifications. Host sections deferred.            |
| Layout          | Single scrollable page               | 4 sections — simple enough for vertical stacking. Scales later.                  |
| Route           | `/[locale]/settings`                 | Top-level, role-agnostic. No need to move when host sections added.              |
| Avatar upload   | Supabase Storage                     | Already in the stack, no extra service needed.                                   |
| Password change | Email-based reset                    | Most secure, simplest with Supabase Auth. No current password handling.          |
| Architecture    | Hybrid (server fetch, client submit) | Server components fetch data, client components handle forms via Server Actions. |

## Sections

### 1. Profile

- **Avatar**: circular preview, click to upload. Supabase Storage bucket. Client-side preview before upload.
- **Full Name**: text input, required.
- **Phone**: text input, optional.
- Save button per section.

### 2. Preferences

- **Language**: dropdown select — English, Thai. Changing locale triggers redirect to `/[newLocale]/settings`.
- **Currency**: dropdown select — THB, USD.
- Save button per section.

### 3. Account

- **Email**: read-only display. Managed by auth provider.
- **Password**: "Send reset email" button. Calls Supabase `resetPasswordForEmail`. Shows success toast.

### 4. Notifications

- **Booking confirmations**: toggle, default on.
- **Messages**: toggle, default on.
- **Promotions**: toggle, default off.
- Save button per section.

### 5. Danger Zone

- Red-bordered card at the bottom.
- **Delete account**: button opens confirmation modal. User must type their email to confirm. Triggers account deletion.

## Database Changes

### New table: `notification_preferences`

| Column                 | Type                                     | Default | Notes                      |
| ---------------------- | ---------------------------------------- | ------- | -------------------------- |
| `userId`               | uuid (PK, FK → users, ON DELETE CASCADE) | —       | One row per user           |
| `bookingConfirmations` | boolean                                  | `true`  | Email on booking confirmed |
| `messages`             | boolean                                  | `true`  | Email on new message       |
| `promotions`           | boolean                                  | `false` | Deals and offers           |
| `updatedAt`            | timestamp with tz                        | `now()` | Last modified              |

No changes to existing tables.

### Handling missing rows

New users won't have a `notification_preferences` row. The settings page query should fall back to defaults (`bookingConfirmations: true`, `messages: true`, `promotions: false`) when no row exists. The `updateNotifications` Server Action uses an upsert (INSERT ... ON CONFLICT DO UPDATE) to create the row on first save.

## File Structure

```
app/[locale]/settings/
  page.tsx              — Server component: auth guard, fetch user data, render sections
  layout.tsx            — Metadata, authenticated layout wrapper

src/features/settings/
  components/
    ProfileForm.tsx     — Client: avatar upload, name, phone
    PreferencesForm.tsx — Client: language/currency dropdowns
    AccountSection.tsx  — Client: email display, password reset button
    NotificationsForm.tsx — Client: toggle switches
    DangerZone.tsx      — Client: delete with confirmation modal
  actions/
    updateProfile.ts    — Server Action: validate + update fullName, phone
    updateAvatar.ts     — Server Action: upload to Supabase Storage, update avatarUrl
    updatePreferences.ts — Server Action: update locale/currency, redirect on locale change
    sendPasswordReset.ts — Server Action: Supabase resetPasswordForEmail
    updateNotifications.ts — Server Action: upsert notification_preferences row
    deleteAccount.ts    — Server Action: delete user account
  validators/
    settings.ts         — Zod schemas for each form
```

## Security

### Server Action Authorization

Every Server Action must:

1. Verify the user's session via `supabase.auth.getUser()` (not `getSession()` — `getUser()` hits the auth server and can't be spoofed with a tampered JWT).
2. Extract the user ID from the verified session — never accept a user ID from the client/form data.
3. Only modify rows belonging to that authenticated user.

### Avatar Upload Server-Side Validation

- Validate file MIME type by reading magic bytes (not trusting `Content-Type` header or file extension).
- Allowed types: `image/jpeg`, `image/png`, `image/webp`.
- Max file size: 5MB enforced server-side.
- Max dimensions: 2048x2048 (reject oversized images to prevent resource abuse).

### Password Reset Rate Limiting

- The `sendPasswordReset` action must be rate-limited: max 1 request per 60 seconds per user.
- Use existing Upstash Redis rate limiter. Return a generic success message regardless of outcome to prevent email enumeration.

### Account Deletion Authorization

- `deleteAccount` Server Action derives user ID solely from the verified session.
- Validates that the typed email matches the session user's email before proceeding.
- Uses `supabase.auth.admin.deleteUser()` with the service role key (server-side only).

### Avatar URL Visibility

- Avatar URLs are public by design (profile photos are visible to other users in reviews, messages, etc.).
- The `avatars` Supabase Storage bucket should be configured with public read access, authenticated write access.

## Technical Details

### Data Flow

1. `page.tsx` (server) verifies session, then fetches user data, user roles (from `user_roles` table), and notification preferences via Drizzle queries.
2. Passes data as props to client form components. Roles are passed to enable conditional rendering of role-specific sections in future iterations.
3. Each client form uses `useActionState` to call its Server Action.
4. Server Actions validate with Zod, perform DB update, return success/error state.
5. Client shows toast notification on success or inline errors on failure.

### Validation (Zod schemas in `settings.ts`)

- **profileSchema**: `fullName` (string, 1-100 chars, trimmed, no HTML), `phone` (optional, regex for international format, stripped to digits and `+`)
- **preferencesSchema**: `preferredLocale` (enum: en, th), `preferredCurrency` (enum: THB, USD)
- **notificationsSchema**: `bookingConfirmations` (boolean), `messages` (boolean), `promotions` (boolean)

### Avatar Upload

1. Client: file input accepts `image/jpeg, image/png, image/webp`, max 5MB client-side check, preview via `URL.createObjectURL`.
2. Server Action: validate magic bytes + file size + dimensions server-side. Reject invalid files.
3. Upload to Supabase Storage `avatars` bucket (public read, authenticated write) as `{userId}.{ext}`.
4. Update `users.avatarUrl` with the public URL.
5. Old avatar is overwritten (same key).

### Locale Change

1. User selects new language in Preferences form.
2. Server Action updates `users.preferredLocale`.
3. Returns redirect URL: `/[newLocale]/settings`.
4. Client performs `router.push()` to the new locale URL.

### Password Reset

1. User clicks "Send reset email".
2. Server Action calls `supabase.auth.resetPasswordForEmail(email)`.
3. Returns success state.
4. Client shows "Reset email sent" toast.

### Account Deletion

1. User clicks "Delete account" in Danger Zone.
2. Confirmation modal appears: "Type your email to confirm".
3. On confirm, Server Action hard-deletes user from Supabase Auth via `supabase.auth.admin.deleteUser(userId)`. This cascades to all DB tables via ON DELETE CASCADE foreign keys.
4. Clears session cookies and redirects to homepage.

### Internationalization

- All UI text uses `useTranslations('settings')` (client) or `getTranslations('settings')` (server).
- New translation keys added to both `messages/en.json` and `messages/th.json` under a `"settings"` namespace.

### Auth Guard

- **Middleware update required**: The current middleware (`proxy.ts`) only protects `(host)` and `(admin)` route groups. `/[locale]/settings` is a top-level route and is NOT protected. The `isAccountRoute()` helper in `auth.ts` exists but checks for `/account` and is not wired into the proxy. We must either:
  - Update `isAccountRoute()` to match `/settings` and add an auth check in `proxy.ts` for account routes, OR
  - Add `/settings` to the middleware's protected route logic directly.
  - **Chosen approach**: Update `isAccountRoute()` to match both `/account` and `/settings`, then add a check in `proxy.ts` that redirects unauthenticated users from account routes to login.
- `page.tsx` additionally verifies session via `supabase.auth.getUser()` as a second layer of defense.
- If no session, redirect to login.

## UI Design

- Each section is a white card with rounded corners and subtle border.
- Section title + subtitle at the top of each card.
- Save button right-aligned at the bottom of each editable section.
- Danger Zone has a red border to signal caution.
- Toast notifications for success/error feedback.
- Responsive: full-width on mobile, max-width 640px centered on desktop.
- Follows existing Tailwind CSS patterns (no component library).
