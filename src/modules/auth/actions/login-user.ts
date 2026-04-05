"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { serverEnv } from "@/config/env.server";
import { loginSchema } from "../validators/login";
import { logger } from "@/shared/lib/logger";
import { redirect } from "@/shared/lib/i18n/routing";
import { headers } from "next/headers";
import type { LoginResult } from "../types";

async function verifyTurnstile(token: string | null, ip: string | null): Promise<boolean> {
  if (!serverEnv.TURNSTILE_SECRET_KEY) return false;
  if (!token) return false;

  const body: Record<string, string> = {
    secret: serverEnv.TURNSTILE_SECRET_KEY,
    response: token,
  };

  if (ip) {
    body["remoteip"] = ip;
  }

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });

  const data = (await res.json()) as { success: boolean; hostname: string };

  if (serverEnv.EXPECTED_HOSTNAME && data.hostname !== serverEnv.EXPECTED_HOSTNAME) {
    return false;
  }

  return data.success === true;
}

function isSafeNext(next: string | null): next is string {
  if (!next) return false;

  let decoded: string;
  try {
    decoded = decodeURIComponent(next);
  } catch {
    return false;
  }
  return /^\/[^/\\]/.test(decoded) || decoded === "/";
}

export async function loginUser(
  _prevState: LoginResult | null,
  formData: FormData
): Promise<LoginResult> {
  const raw = {
    email: formData.get("email"),
    password: formData.get("password"),
  };

  const result = loginSchema.safeParse(raw);

  if (!result.success) {
    return { success: false, error: "invalidCredentials" };
  }

  const input = result.data;

  const rawToken = formData.get("cf-turnstile-response");

  const headersList = await headers();
  const ip =
    headersList.get("x-vercel-forwarded-for") ??
    headersList.get("x-forwarded-for")?.split(",")[0].trim() ??
    null;

  const isHuman = await verifyTurnstile(typeof rawToken === "string" ? rawToken : null, ip);

  if (!isHuman) {
    return { success: false, error: "invalidTurnstile" };
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (signInError) {
    if (signInError.code === "invalid_credentials") {
      return { success: false, error: "invalidCredentials" };
    }
    logger.error({ error: signInError }, "Supabase signInWithPassword failed");
    return { success: false, error: "serverError" };
  }

  const locale = headersList.get("x-next-intl-locale") ?? "en";

  const next = formData.get("next");
  const nextPath = typeof next === "string" ? next : null;
  redirect({ href: isSafeNext(nextPath) ? nextPath : "/", locale });
  return { success: false, error: "serverError" };
}
