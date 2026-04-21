"use server";

import { inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { revalidatePath } from "next/cache";
import { db } from "@/shared/db";
import {
  properties,
  propertyTranslations,
  propertyAmenities,
  amenities,
} from "@/shared/db/schema/property";
import { auditLog } from "@/shared/db/schema/audit";
import { createClient } from "@/shared/lib/supabase/server";
import { logger } from "@/shared/lib/logger";
import { createPropertyDraftSchema } from "@/modules/host/validators/property";
import { getHostProfileOrThrow } from "@/modules/host/queries/get-host-profile-or-throw";
import { LOCALES } from "@/shared/types";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

type Result =
  | { success: true; propertyId: string }
  | { success: false; fieldErrors: Record<string, string[]> };

export async function createPropertyDraft(raw: unknown): Promise<Result> {
  // 1. Authenticate
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { success: false, fieldErrors: {} };

  // 2. Validate — safeParse returns fieldErrors, never throws 500
  const parsed = createPropertyDraftSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }
  const input = parsed.data;

  // 3. host_id = host_profiles.id (NOT user.id) — narrow catch to avoid swallowing real DB errors
  let hostProfileId: string;
  try {
    hostProfileId = (await getHostProfileOrThrow(user.id)).id;
  } catch (err) {
    if (err instanceof Error && err.message === "HOST_PROFILE_NOT_FOUND") {
      return { success: false, fieldErrors: { _root: ["HOST_PROFILE_NOT_FOUND"] } };
    }
    throw err;
  }

  // 4. Verify amenity IDs exist before transaction (prevent FK timing oracle)
  if (input.amenityIds.length > 0) {
    let found: { id: string }[];
    try {
      found = await db
        .select({ id: amenities.id })
        .from(amenities)
        .where(inArray(amenities.id, input.amenityIds));
    } catch (err) {
      logger.error({ err, userId: user.id }, "createPropertyDraft: amenity check failed");
      return { success: false, fieldErrors: { _root: ["DRAFT_FAILED"] } };
    }
    if (found.length !== input.amenityIds.length) {
      return { success: false, fieldErrors: { amenityIds: ["INVALID_AMENITY_IDS"] } };
    }
  }

  // Guard: all-special-char name slugifies to empty string → fall back to nanoid-only
  const rawSlug = slugify(input.translations.en.name);
  const slug = rawSlug ? `${rawSlug}-${nanoid(6)}` : nanoid(10);

  try {
    const propertyId = await db.transaction(async (tx) => {
      // 5a. INSERT property row
      const [inserted] = await tx
        .insert(properties)
        .values({
          hostId: hostProfileId,
          slug,
          type: input.type,
          status: "draft",
          bookingMode: input.bookingMode,
          paymentPolicy: input.paymentPolicy,
          cancellationPolicy: input.cancellationPolicy,
          petFriendly: input.petFriendly,
          latitude: String(input.latitude),
          longitude: String(input.longitude),
        })
        .returning({ id: properties.id });

      if (!inserted) throw new Error("INSERT_FAILED");
      const id = inserted.id;

      // 5b. UPDATE PostGIS geography — must be in same tx (raw SQL required for geo types)
      await tx.execute(
        sql`UPDATE properties SET location = ST_SetSRID(ST_MakePoint(${input.longitude}, ${input.latitude}), 4326)::geography WHERE id = ${id}`
      );

      // 5c. INSERT bilingual translations (th + en)
      await tx.insert(propertyTranslations).values([
        { propertyId: id, locale: "th", ...input.translations.th },
        { propertyId: id, locale: "en", ...input.translations.en },
      ]);

      // 5d. INSERT amenities (many-to-many junction table)
      if (input.amenityIds.length > 0) {
        await tx
          .insert(propertyAmenities)
          .values(input.amenityIds.map((amenityId) => ({ propertyId: id, amenityId })));
      }

      // 5e. Audit log — insert-only, immutable (financial compliance)
      await tx.insert(auditLog).values({
        entityType: "property",
        entityId: id,
        action: "property.created",
        newValue: { slug, type: input.type, hostId: hostProfileId },
        performedBy: user.id,
      });

      return id;
    });

    // Revalidate all locale paths — iterate LOCALES constant so adding a locale needs no code change
    LOCALES.forEach((locale) => revalidatePath(`/${locale}/properties`, "page"));
    logger.info(
      { userId: user.id, propertyId, action: "property.draft.created" },
      "Property draft created"
    );
    return { success: true, propertyId };
  } catch (err) {
    logger.error({ err, userId: user.id }, "createPropertyDraft failed");
    return { success: false, fieldErrors: { _root: ["DRAFT_FAILED"] } };
  }
}
