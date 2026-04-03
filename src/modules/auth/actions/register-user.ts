"use server";

import { createClient, createAdminClient } from "@/shared/lib/supabase/server";
import { serverEnv } from "@/config/env.server";

import { registerSchema } from "../validators/register";

import { db } from "@/shared/db";
import { users, userRoles } from "@/shared/db/schema/user";

import { logger } from "@/shared/lib/logger";

import type { RegisterResult } from "../types";

async function verifyTurnstile(token: string): Promise<boolean> {
  // 1. ถ้าไม่มี secret key (dev mode) → return ???
  if (!serverEnv.TURNSTILE_SECRET_KEY || !token) {
    return false;
  }

  // 2. fetch POST ไปที่ Cloudflare endpoint
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // 3. body ต้องมี secret และ response (token)
    body: JSON.stringify({
      secret: serverEnv.TURNSTILE_SECRET_KEY,
      response: token,
    }),
  });

  // 3. body ต้องมี secret และ response (token)
  const data = (await res.json()) as { success: boolean };
  // 4. return data.success === true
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
    return { success: false, error: "serverError" };
  }

  const input = result.data;

  const turnstileToken = formData.get("cf-turnstile-response");
  if (!turnstileToken || typeof turnstileToken !== "string") {
    return { success: false, error: "invalidTurnstile" };
  }

  const isHuman = await verifyTurnstile(turnstileToken);
  if (!isHuman) {
    return { success: false, error: "invalidTurnstile" };
  }

  const supabase = await createClient();

  const { data: authData, error: signUpError } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: { full_name: input.fullName },
    },
  });

  if (signUpError) {
    if (signUpError.code === "user_already_exists") {
      logger.info({ email: input.email }, "Register attempt on existing account");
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
  return { success: true, email: input.email };
}
