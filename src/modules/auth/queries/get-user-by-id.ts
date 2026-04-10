import "server-only";

import { db } from "@/shared/db";
import { users } from "@/shared/db/schema/user";
import { eq } from "drizzle-orm";

export async function getUserById(id: string): Promise<{ avatarUrl: string | null } | null> {
  const rows = await db
    .select({ avatarUrl: users.avatarUrl })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  return rows[0] ?? null;
}
