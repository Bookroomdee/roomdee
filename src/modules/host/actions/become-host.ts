"use server";

import { eq, and } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "@/shared/db";
import { hostProfiles, userRoles } from "@/shared/db/schema/user";
import { auditLog } from "@/shared/db/schema/audit";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { serverEnv } from "@/config/env.server";
import { DEFAULT_COMMISSION_RATE } from "@/config/constants";
import { becomeHostSchema, type BecomeHostInput } from "@/modules/host/validators/become-host";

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

  // 3. Check user doesn't already have host role
  const existingRole = await db
    .select()
    .from(userRoles)
    .where(and(eq(userRoles.userId, user.id), eq(userRoles.role, "host")));

  if (existingRole.length > 0) {
    return { error: "alreadyHost" };
  }

  // 4. Transaction: encrypt Tax ID, insert hostProfile + userRole + audit log
  try {
    await db.transaction(async (tx) => {
      // Encrypt Tax ID with pgcrypto
      const encryptedTaxId = await tx.execute(
        sql`SELECT pgp_sym_encrypt(${input.taxId}, ${serverEnv.ENCRYPTION_KEY}) AS encrypted`
      );
      const taxIdEncrypted = (encryptedTaxId[0] as { encrypted: string }).encrypted;

      // Insert host profile
      const [profile] = await tx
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
        newValue: { role: "host", hostProfileId: profile.id, payoutProvider: input.payoutProvider },
        performedBy: user.id,
      });
    });

    logger.info({ userId: user.id, action: "becomeHost.success" }, "User upgraded to host");
  } catch (err) {
    logger.error(
      { err, userId: user.id, action: "becomeHost.failed" },
      "Failed to upgrade user to host"
    );
    return { error: "generic" };
  }

  return {};
}
