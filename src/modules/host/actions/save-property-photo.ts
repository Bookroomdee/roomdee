"use server";

import { eq, and } from "drizzle-orm";
import { db } from "@/shared/db";
import { properties, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { savePropertyPhotoSchema } from "@/modules/host/validators/property";
import { clientEnv } from "@/config/env.client";

type Result = { success: true; photoId: string } | { success: false; error: string };

export async function savePropertyPhoto(input: {
  propertyId: string;
  storagePath: string;
  sortOrder: number;
}): Promise<Result> {
  // 1. Auth
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { success: false, error: "UNAUTHORIZED" };

  // 2. Validate
  const parsed = savePropertyPhotoSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "INVALID_INPUT" };
  const data = parsed.data;

  // 3. Verify property belongs to this host (IDOR prevention)
  let owned: { propertyId: string }[];
  try {
    owned = await db
      .select({ propertyId: properties.id })
      .from(properties)
      .innerJoin(
        hostProfiles,
        and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
      )
      .where(eq(properties.id, data.propertyId));
  } catch (err) {
    logger.error({ err, userId: user.id }, "savePropertyPhoto: DB ownership check failed");
    return { success: false, error: "DB_ERROR" };
  }

  if (owned.length === 0) return { success: false, error: "PROPERTY_NOT_FOUND" };

  // 4. Reject path traversal segments + verify prefix (FIND-001 / FIND-003)
  // `..` is not resolved by S3-compatible storage but still corrupts DB records
  if (data.storagePath.includes("..")) {
    logger.warn(
      { userId: user.id, storagePath: data.storagePath },
      "savePropertyPhoto: path traversal attempt"
    );
    return { success: false, error: "INVALID_STORAGE_PATH" };
  }
  // storagePath is path within the bucket (no bucket name prefix) e.g. "userId/propertyId/uuid.jpg"
  const expectedPrefix = `${user.id}/${data.propertyId}/`;
  if (!data.storagePath.startsWith(expectedPrefix)) {
    logger.warn(
      { userId: user.id, storagePath: data.storagePath },
      "Storage path prefix mismatch — possible IDOR attempt"
    );
    return { success: false, error: "INVALID_STORAGE_PATH" };
  }

  // 5. Derive URL server-side — bucket name is hardcoded, storagePath is path within bucket
  const derivedUrl = `${clientEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/property-photos/${data.storagePath}`;

  // 6. Insert photo metadata — return DB row ID so client can sync dbId for deletePropertyPhoto
  try {
    const [inserted] = await db
      .insert(propertyPhotos)
      .values({
        propertyId: data.propertyId,
        storagePath: data.storagePath,
        url: derivedUrl,
        thumbnailUrl: derivedUrl,
        sortOrder: data.sortOrder,
      })
      .returning({ photoId: propertyPhotos.id });

    if (!inserted) {
      logger.error(
        { userId: user.id, storagePath: data.storagePath },
        "savePropertyPhoto: insert returned no row"
      );
      return { success: false, error: "INSERT_FAILED" };
    }
    return { success: true, photoId: inserted.photoId };
  } catch (err) {
    logger.error(
      { err, userId: user.id, storagePath: data.storagePath },
      "savePropertyPhoto DB insert failed — orphaned storage file at storagePath"
    );
    return { success: false, error: "DB_INSERT_FAILED" };
  }
}
