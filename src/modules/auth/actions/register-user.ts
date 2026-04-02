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
