"use server";

import { eq, and } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "@/shared/db";
import { hostProfiles, userRoles } from "@/shared/db/schema/user";
import { auditLog } from "@/shared/db/schema/audit";
import { createClient, createAdminClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { serverEnv } from "@/config/env.server";
import { DEFAULT_COMMISSION_RATE } from "@/config/constants";
import { becomeHostSchema, type BecomeHostInput } from "@/modules/host/validators/become-host";

class BecomeHostError extends Error {
  constructor(public code: "ALREADY_HOST" | "ENCRYPTION_FAILED" | "PROFILE_INSERT_FAILED") {
    super(code);
  }
}

export async function becomeHost(raw: unknown): Promise<{ error?: string }> {
  // 1. Authenticate
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "generic" };
  }

  // 2. Validate input
  const result = becomeHostSchema.safeParse(raw);
  if (!result.success) {
    return { error: "generic" };
  }
  const input: BecomeHostInput = result.data;

  // 4. Transaction: encrypt Tax ID, insert hostProfile + userRole + audit log
  try {
    await db.transaction(async (tx) => {
      const existingRole = await tx
        .select()
        .from(userRoles)
        .where(and(eq(userRoles.userId, user.id), eq(userRoles.role, "host")));

      if (existingRole.length > 0) throw new BecomeHostError("ALREADY_HOST");
      // Encrypt Tax ID with pgcrypto
      const encryptedResult = await tx.execute(
        sql`SELECT pgp_sym_encrypt(${input.taxId}, ${serverEnv.ENCRYPTION_KEY}::text) AS encrypted`
      );
      const taxIdEncrypted = (encryptedResult[0] as { encrypted: string | null }).encrypted;

      if (!taxIdEncrypted) {
        throw new BecomeHostError("ENCRYPTION_FAILED");
      }

      // Insert host profile
      const insertResult = await tx
        .insert(hostProfiles)
        .values({
          userId: user.id,
          businessName: input.businessName,
          taxId: taxIdEncrypted,
          opnConnectId: input.payoutProvider === "opn" ? "pending" : null,
          stripeConnectId: input.payoutProvider === "stripe" ? "pending" : null,
          commissionRate: String(DEFAULT_COMMISSION_RATE),
          verified: false,
        })
        .returning({ id: hostProfiles.id });

      if (!insertResult || insertResult.length === 0 || !insertResult[0]?.id) {
        throw new BecomeHostError("PROFILE_INSERT_FAILED");
      }
      const hostProfileId = insertResult[0].id;

      // Insert host role
      await tx.insert(userRoles).values({
        userId: user.id,
        role: "host",
      });

      // Audit log — role change is a security event
      await tx.insert(auditLog).values({
        entityType: "user",
        entityId: user.id,
        action: "role.upgraded_to_host",
        newValue: { role: "host", hostProfileId, payoutProvider: input.payoutProvider },
        performedBy: user.id,
      });
    });

    logger.info({ userId: user.id, action: "becomeHost.success" }, "User upgraded to host");

    // Sync role to Supabase Auth metadata — outside transaction (separate system)
    const adminClient = createAdminClient();
    const { error: metadataError } = await adminClient.auth.admin.updateUserById(user.id, {
      user_metadata: { role: "host" },
    });

    if (metadataError) {
      logger.error(
        { userId: user.id, error: metadataError },
        "CRITICAL: becomeHost DB succeeded but user_metadata.role not updated — user cannot access host routes until fixed"
      );
    }
  } catch (err) {
    if (err instanceof BecomeHostError) {
      logger.warn({ code: err.code, userId: user.id }, "BecomeHostError");
      return { error: err.code };
    }
    logger.error(
      { err, userId: user.id, action: "becomeHost.failed" },
      "Failed to upgrade user to host"
    );
    return { error: "generic" };
  }

  return {};
}
