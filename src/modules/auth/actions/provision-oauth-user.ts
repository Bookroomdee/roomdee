"use server";

import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/shared/db";
import { users, userRoles } from "@/shared/db/schema/user";
import { createClient, createAdminClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { getUserById } from "../queries/get-user-by-id";
import type { ProvisionResult } from "../types";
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

// Validate avatarUrl is a well-formed HTTPS URL before persisting.
// Google returns URLs like https://lh3.googleusercontent.com/a/... — anything
// else (empty string, data: URI, relative path) is treated as absent.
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
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.slice(0, 100)
      : email;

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
    const repairedRole = await getHighestRole(user.id);
    const adminClient = createAdminClient();
    const { error: repairError } = await adminClient.auth.admin.updateUserById(user.id, {
      app_metadata: { role: repairedRole },
    });
    if (repairError) {
      logger.error(
        { userId: user.id, error: repairError },
        "provisionOAuthUser: role repair failed"
      );
    } else {
      logger.info(
        { userId: user.id, role: repairedRole },
        "provisionOAuthUser: missing role repaired"
      );
    }
  }

  // Sync avatar if it changed — wrapped in try/catch because a failed avatar update
  // should not block login (the user is authenticated, avatar is cosmetic).
  if (avatarUrl !== existing.avatarUrl) {
    try {
      await db.update(users).set({ avatarUrl, updatedAt: new Date() }).where(eq(users.id, user.id));
      logger.info({ userId: user.id }, "provisionOAuthUser: avatar URL updated");
    } catch (updateError) {
      logger.error(
        { userId: user.id, error: updateError },
        "provisionOAuthUser: avatar update failed — non-fatal"
      );
    }
  }

  return { success: true };
}
