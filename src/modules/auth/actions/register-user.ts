"use server";

import { createClient, createAdminClient } from "@/shared/lib/supabase/server";
import { serverEnv } from "@/config/env.server";

import { registerSchema } from "@/modules/auth/validators/register";

import { db } from "@/shared/db";
import { users, userRoles } from "@/shared/db/schema/user";

import { logger } from "@/shared/lib/logger";

import type { RegisterResult } from "@/modules/auth/types";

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
    return { success: false, error: "server_error" };
  }

  const input = result.data;

  const turnstileToken = formData.get("cf-turnstile-response");
  if (!turnstileToken || typeof turnstileToken !== "string") {
    return { success: false, error: "invalid_turnstile" };
  }

  const isHuman = await verifyTurnstile(turnstileToken);
  if (!isHuman) {
    return { success: false, error: "invalid_turnstile" };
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
      return { success: false, error: "duplicate_email" };
      //สามารถใช้ logger info จดเมลซ้ำได้
    }

    logger.error({ error: signUpError }, "Supabase signUp failed");
    return { success: false, error: "server_error" };
  }

  if (!authData.user) {
    logger.error(
      { response: authData },
      "Critical: Supabase signup succeeded but returned no user data"
    );
    return { success: false, error: "server_error" };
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
  } catch (error) {
    logger.error({ error, userId }, "Database transaction failed, rolling back Supabase user");

    const adminAuthClient = await createAdminClient();
    await adminAuthClient.auth.admin.deleteUser(userId);

    return { success: false, error: "server_error" };
  }
  return { success: true, email: input.email };
}
