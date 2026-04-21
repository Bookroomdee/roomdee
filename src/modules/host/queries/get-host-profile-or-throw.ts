import { eq } from "drizzle-orm";
import { db } from "@/shared/db";
import { hostProfiles } from "@/shared/db/schema/user";

export async function getHostProfileOrThrow(userId: string): Promise<{ id: string }> {
  const rows = await db
    .select({ id: hostProfiles.id })
    .from(hostProfiles)
    .where(eq(hostProfiles.userId, userId));

  if (rows.length === 0 || !rows[0]) {
    throw new Error("HOST_PROFILE_NOT_FOUND");
  }
  return { id: rows[0].id };
}
