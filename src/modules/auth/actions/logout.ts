"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { redirect } from "next/navigation";

export async function logout(): Promise<void> {
  const supabase = await createClient();
  // scope: "local" — clears current session only.
  // Use scope: "global" only after security events (e.g. password reset).
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
