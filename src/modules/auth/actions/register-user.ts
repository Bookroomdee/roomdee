"use server";

import { createClient, createAdminClient } from "@/shared/lib/supabase/server";
import { serverEnv } from "@/config/env.server";

import { registerSchema } from "../validators/register";

import { db } from "@/shared/db";
import { users, userRoles } from "@/shared/db/schema/user";

import { logger } from "@/shared/lib/logger";

import type { RegisterResult } from "../types";

import { headers } from "next/headers";

async function verifyTurnstile(token: string, ip: string | null): Promise<boolean> {
  if (!serverEnv.TURNSTILE_SECRET_KEY || !token) {
    return false;
  }

  const body: Record<string, string> = {
    secret: serverEnv.TURNSTILE_SECRET_KEY,
    response: token,
  };

  if (ip) {
    body.remoteip = ip;
  }

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });

  const data = (await res.json()) as { success: boolean; hostname: string };

  if (serverEnv.EXPECTED_HOSTNAME && data.hostname !== serverEnv.EXPECTED_HOSTNAME) {
    return false;
  }

  return data.success === true;
}

export async function registerUser(
  _prevState: RegisterResult | null,
  formData: FormData
): Promise<RegisterResult> {
  const raw = {
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  };

  const result = registerSchema.safeParse(raw);

  if (!result.success) {
    return { success: false, error: "validationError" };
  }

  const input = result.data;

  const turnstileToken = formData.get("cf-turnstile-response");
  if (!turnstileToken || typeof turnstileToken !== "string") {
    return { success: false, error: "invalidTurnstile" };
  }

  const headersList = await headers();
  const ip =
    headersList.get("x-vercel-forwarded-for") ??
    headersList.get("x-forwarded-for")?.split(",")[0].trim() ??
    null;

  const isHuman = await verifyTurnstile(turnstileToken, ip);

  if (!isHuman) {
    return { success: false, error: "invalidTurnstile" };
  }

  const supabase = await createClient();

  const { data: authData, error: signUpError } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: { full_name: input.fullName, role: "guest" },
    },
  });

  if (signUpError) {
    if (signUpError.code === "user_already_exists") {
      return { success: true, email: input.email };
    }

    logger.error({ error: signUpError }, "Supabase signUp failed");
    return { success: false, error: "serverError" };
  }

  if (!authData.user) {
    logger.error(
      { response: authData },
      "Critical: Supabase signup succeeded but returned no user data"
    );
    return { success: false, error: "serverError" };
  }

  const userId = authData.user.id;

  try {
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        fullName: input.fullName,
        email: input.email,
      });

      await tx.insert(userRoles).values({
        userId: userId,
        role: "guest",
      });
    });
  } catch (txError) {
    logger.error({ error: txError, userId }, "Database transaction failed, attempting rollback");
    try {
      const adminAuthClient = await createAdminClient();
      await adminAuthClient.auth.admin.deleteUser(userId);
      logger.info({ userId }, "Rollback successful — orphaned auth user deleted");
      return { success: false, error: "serverError" };
    } catch (rollbackError) {
      logger.error(
        { error: rollbackError, userId },
        "CRITICAL: Rollback failed — zombie auth user exists, manual cleanup required"
      );
      return { success: false, error: "serverError" };
    }
  }

  // Set role in app_metadata — server-only field, cannot be modified by client
  // Must be done after DB transaction succeeds; outside signUp() because app_metadata requires service role key
  const adminClient = await createAdminClient();
  const { error: metadataError } = await adminClient.auth.admin.updateUserById(userId, {
    app_metadata: { role: "guest" },
  });
  if (metadataError) {
    logger.error(
      { userId, error: metadataError },
      "CRITICAL: user created but app_metadata.role not set — user JWT will have no role until fixed"
    );
  }

  return { success: true, email: input.email };
}
