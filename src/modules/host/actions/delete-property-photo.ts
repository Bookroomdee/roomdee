"use server";

import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/shared/db";
import { propertyPhotos, properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";

const uuidSchema = z.string().uuid();

type Result = { success: true } | { success: false; error: string };

export async function deletePropertyPhoto(photoId: string): Promise<Result> {
  if (!uuidSchema.safeParse(photoId).success) return { success: false, error: "INVALID_PHOTO_ID" };

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return { success: false, error: "UNAUTHORIZED" };

  // Fetch photo + verify ownership in one query (IDOR protection)
  let rows: { storagePath: string }[];
  try {
    rows = await db
      .select({ storagePath: propertyPhotos.storagePath })
      .from(propertyPhotos)
      .innerJoin(properties, eq(properties.id, propertyPhotos.propertyId))
      .innerJoin(
        hostProfiles,
        and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
      )
      .where(eq(propertyPhotos.id, photoId));
  } catch (err) {
    logger.error(
      { err, photoId, userId: user.id },
      "deletePropertyPhoto: DB ownership check failed"
    );
    return { success: false, error: "DB_ERROR" };
  }

  if (rows.length === 0) return { success: false, error: "NOT_FOUND" };

  const { storagePath } = rows[0];

  // Delete from Storage first — if this fails we keep the DB row (consistent state)
  const { error: storageError } = await supabase.storage
    .from("property-photos")
    .remove([storagePath]);
  if (storageError) {
    logger.error({ storageError, photoId, userId: user.id }, "Failed to delete photo from Storage");
    return { success: false, error: "STORAGE_DELETE_FAILED" };
  }

  try {
    await db.delete(propertyPhotos).where(eq(propertyPhotos.id, photoId));
  } catch (err) {
    logger.error(
      { err, photoId, userId: user.id, storagePath },
      "deletePropertyPhoto: DB delete failed after Storage delete — stale DB record remains"
    );
    return { success: false, error: "DB_DELETE_FAILED" };
  }

  return { success: true };
}
