import { cache } from "react";
import { createClient } from "./server";

// cache() deduplicates calls within the same request render tree —
// layout and pages both call this without firing two Supabase Auth requests
export const getAuthUser = cache(async () => {
  const supabase = await createClient();
  return supabase.auth.getUser();
});
