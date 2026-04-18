import { eq, and } from "drizzle-orm";
import { db } from "@/shared/db";
import { amenities, amenityTranslations } from "@/shared/db/schema/property";
import type { Locale } from "@/shared/types";

export type AmenityWithTranslation = {
  id: string;
  slug: string;
  icon: string;
  name: string;
};

export async function getAmenities(locale: Locale): Promise<AmenityWithTranslation[]> {
  const rows = await db
    .select({
      id: amenities.id,
      slug: amenities.slug,
      icon: amenities.icon,
      name: amenityTranslations.name,
    })
    .from(amenities)
    .innerJoin(
      amenityTranslations,
      and(eq(amenityTranslations.amenityId, amenities.id), eq(amenityTranslations.locale, locale))
    )
    .orderBy(amenities.slug);

  return rows;
}
