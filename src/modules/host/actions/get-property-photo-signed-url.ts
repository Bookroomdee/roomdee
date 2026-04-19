"use server";

import { randomUUID } from "crypto";
import { eq, and, count } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/shared/db";
import { properties, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { rateLimit } from "@/shared/middleware/rate-limit";
import { photoSignedUrlSchema } from "@/modules/host/validators/property";

type AllowedMime = "image/jpeg" | "image/png" | "image/webp";
const MIME_EXT: Record<AllowedMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_PHOTOS = 20;

// UUID validation — prevents path traversal or malformed IDs reaching DB or storage path
const uuidSchema = z.string().uuid();

type Result =
  | { success: true; signedUrl: string; storagePath: string }
  | { success: false; error: string };

export async function getPropertyPhotoSignedUrl(
  propertyId: string,
  mimeType: string,
  fileSizeBytes: number
): Promise<Result> {
  // 0. Validate propertyId is UUID before auth — prevents path injection in storagePath construction
  if (!uuidSchema.safeParse(propertyId).success)
    return { success: false, error: "INVALID_PROPERTY_ID" };

  // 1. Auth
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { success: false, error: "UNAUTHORIZED" };

  // 1b. Rate limit: max upload requests per user (defence-in-depth)
  const { success: notLimited } = await rateLimit(user.id, "upload");
  if (!notLimited) return { success: false, error: "RATE_LIMITED" };

  // 2. Validate MIME + size via schema (single source of truth — replaces fragmented manual checks)
  const parsed = photoSignedUrlSchema.safeParse({ propertyId, mimeType, fileSizeBytes });
  if (!parsed.success) return { success: false, error: "INVALID_INPUT" };
  const validInput = parsed.data;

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
      .where(eq(properties.id, validInput.propertyId));
  } catch (err) {
    logger.error(
      { err, userId: user.id, propertyId },
      "getPropertyPhotoSignedUrl: DB ownership check failed"
    );
    return { success: false, error: "DB_ERROR" };
  }

  if (owned.length === 0) return { success: false, error: "PROPERTY_NOT_FOUND" };

  // 5. Check photo count cap
  let countRow: { count: number | string } | undefined;
  try {
    [countRow] = await db
      .select({ count: count() })
      .from(propertyPhotos)
      .where(eq(propertyPhotos.propertyId, validInput.propertyId));
  } catch (err) {
    logger.error(
      { err, userId: user.id, propertyId },
      "getPropertyPhotoSignedUrl: DB count check failed"
    );
    return { success: false, error: "DB_ERROR" };
  }

  // Number() cast: Drizzle count() on PostgreSQL bigint may return string in some driver versions
  if (Number(countRow?.count ?? 0) >= MAX_PHOTOS)
    return { success: false, error: "MAX_PHOTOS_REACHED" };

  // 6. Generate server-side filename (never use client filename — prevents path traversal)
  const ext = MIME_EXT[validInput.mimeType];
  const storagePath = `property-photos/${user.id}/${validInput.propertyId}/${randomUUID()}.${ext}`;

  // 7. Create signed upload URL (1hr TTL)
  // createSignedUploadUrl only accepts { upsert } — TTL is set at bucket level in Supabase Dashboard
  const { data, error } = await supabase.storage
    .from("property-photos")
    .createSignedUploadUrl(storagePath);

  if (error || !data) {
    logger.error({ error, userId: user.id, propertyId }, "Failed to create signed upload URL");
    return { success: false, error: "SIGNED_URL_FAILED" };
  }

  return { success: true, signedUrl: data.signedUrl, storagePath };
}
