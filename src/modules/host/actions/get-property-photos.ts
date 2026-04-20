"use server";

import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/shared/db";
import { properties, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";

const uuidSchema = z.string().uuid();

type Photo = {
  id: string;
  storagePath: string;
  url: string;
  sortOrder: number;
  signedUrl: string | null; // null = storage failed for this path; caller must filter before display
};
type Result = { success: true; photos: Photo[] } | { success: false; error: string };

export async function getPropertyPhotos(propertyId: string): Promise<Result> {
  if (!uuidSchema.safeParse(propertyId).success)
    return { success: false, error: "INVALID_PROPERTY_ID" };

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return { success: false, error: "UNAUTHORIZED" };

  let owned: { id: string }[];
  try {
    owned = await db
      .select({ id: properties.id })
      .from(properties)
      .innerJoin(
        hostProfiles,
        and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
      )
      .where(eq(properties.id, propertyId));
  } catch (err) {
    logger.error(
      { err, userId: user.id, propertyId },
      "getPropertyPhotos: DB ownership check failed"
    );
    return { success: false, error: "DB_ERROR" };
  }
  if (owned.length === 0) return { success: false, error: "NOT_FOUND" };

  let rows: { id: string; storagePath: string; url: string; sortOrder: number }[];
  try {
    rows = await db
      .select({
        id: propertyPhotos.id,
        storagePath: propertyPhotos.storagePath,
        url: propertyPhotos.url,
        sortOrder: propertyPhotos.sortOrder,
      })
      .from(propertyPhotos)
      .where(eq(propertyPhotos.propertyId, propertyId))
      .orderBy(propertyPhotos.sortOrder);
  } catch (err) {
    logger.error({ err, userId: user.id, propertyId }, "getPropertyPhotos: DB photos fetch failed");
    return { success: false, error: "DB_ERROR" };
  }

  if (rows.length === 0) return { success: true, photos: [] };

  // storagePath in DB includes the bucket subfolder prefix (e.g. "property-photos/userId/…")
  // because createSignedUploadUrl was called with that full path — so use it as-is.
  const paths = rows.map((r) => r.storagePath);
  const { data: signed, error: signedError } = await supabase.storage
    .from("property-photos")
    .createSignedUrls(paths, 60 * 60); // 1hr TTL

  if (signedError || !signed) return { success: false, error: "SIGNED_URL_FAILED" };

  const photos: Photo[] = rows.map((row, i) => ({
    ...row,
    signedUrl: signed[i]?.signedUrl ?? null,
  }));

  return { success: true, photos };
}
