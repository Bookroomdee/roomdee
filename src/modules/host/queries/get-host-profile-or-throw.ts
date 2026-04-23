import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/shared/db";
import { hostProfiles } from "@/shared/db/schema/user";

// cache() deduplicates calls within the same request render tree —
// layout, pages, and queries all resolve the same hostProfileId with one DB round-trip
export const getHostProfileOrThrow = cache(async (userId: string): Promise<{ id: string }> => {
  const rows = await db
    .select({ id: hostProfiles.id })
    .from(hostProfiles)
    .where(eq(hostProfiles.userId, userId));

  if (rows.length === 0 || !rows[0]) {
    throw new Error("HOST_PROFILE_NOT_FOUND");
  }
  return { id: rows[0].id };
});
