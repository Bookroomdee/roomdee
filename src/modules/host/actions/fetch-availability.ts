"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { getAvailability, type AvailabilityRow } from "@/modules/host/queries/get-availability";
import { GetAvailabilitySchema } from "@/modules/host/validators/availability";

export async function fetchAvailabilityAction(rawInput: unknown): Promise<AvailabilityRow[]> {
  // 1. Authenticate — supabase.auth.getUser() ALWAYS (never getSession())
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error("UNAUTHORIZED");

  // 2. Validate — Zod .parse() (throws ZodError on invalid input)
  // NOTE: userId is injected from server-side auth, overwriting any client-provided value
  // NOTE: Guard against null rawInput to prevent TypeError when spreading
  const safeInput = rawInput !== null && typeof rawInput === "object" ? rawInput : {};
  const input = GetAvailabilitySchema.parse({ ...safeInput, userId: user.id });

  // 3. Query — getAvailability enforces ownership via INNER JOINs
  return getAvailability(input);
}
