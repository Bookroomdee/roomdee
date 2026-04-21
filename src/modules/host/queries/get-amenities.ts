import { eq, and, count as countFn } from "drizzle-orm";
import { db } from "@/shared/db";
import { amenities, amenityTranslations } from "@/shared/db/schema/property";
import { logger } from "@/shared/lib/logger";
import type { Locale } from "@/shared/types";

export type AmenityWithTranslation = {
  id: string;
  slug: string;
  icon: string;
  name: string;
};

export async function getAmenities(locale: Locale): Promise<AmenityWithTranslation[]> {
  try {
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

    // Warn when innerJoin drops amenities that lack a translation for this locale — fix at seed time
    // Inner try so a count failure doesn't discard the successfully fetched rows
    try {
      const [total] = await db.select({ count: countFn() }).from(amenities);
      if (rows.length < Number(total?.count ?? 0)) {
        logger.warn(
          { locale, returned: rows.length, total: Number(total?.count ?? 0) },
          "getAmenities: some amenities have no translation for this locale — check seed data"
        );
      }
    } catch (countErr) {
      logger.warn(
        { countErr, locale },
        "getAmenities: count check failed — skipping mismatch warning"
      );
    }

    return rows;
  } catch (err) {
    logger.error({ err, locale }, "getAmenities: DB query failed");
    return [];
  }
}
