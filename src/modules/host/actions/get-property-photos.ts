"use server";

import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/shared/db";
import { properties, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { createClient } from "@/shared/lib/supabase/server";

const uuidSchema = z.string().uuid();

type Photo = { id: string; storagePath: string; url: string; sortOrder: number };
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

  const owned = await db
    .select({ id: properties.id })
    .from(properties)
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, user.id))
    )
    .where(eq(properties.id, propertyId));
  if (owned.length === 0) return { success: false, error: "NOT_FOUND" };

  const photos = await db
    .select({
      id: propertyPhotos.id,
      storagePath: propertyPhotos.storagePath,
      url: propertyPhotos.url,
      sortOrder: propertyPhotos.sortOrder,
    })
    .from(propertyPhotos)
    .where(eq(propertyPhotos.propertyId, propertyId))
    .orderBy(propertyPhotos.sortOrder);

  return { success: true, photos };
}
