"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { redirect } from "next/navigation";
import { routing } from "@/shared/lib/i18n/routing";

export async function logout(formData: FormData): Promise<void> {
  const supabase = await createClient();
  // scope: "local" — clears current session only.
  // Use scope: "global" only after security events (e.g. password reset).
  await supabase.auth.signOut({ scope: "local" });

  // Read locale from form — LogoutButton passes it as a hidden input.
  // Whitelist against routing.locales to prevent open redirect.
  const rawLocale = formData.get("locale");
  const locale =
    typeof rawLocale === "string" && (routing.locales as readonly string[]).includes(rawLocale)
      ? rawLocale
      : routing.defaultLocale;

  redirect(`/${locale}/login`);
}
