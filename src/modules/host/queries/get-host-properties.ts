import { desc, asc, lt, gt, and, eq, or } from "drizzle-orm";
import { db } from "@/shared/db";
import { properties, propertyTranslations, propertyPhotos } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { logger } from "@/shared/lib/logger";
import type { Locale, PropertyStatus, PropertyType } from "@/shared/types";

const DEFAULT_PAGE_SIZE = 20;

export type PropertyListItem = {
  id: string;
  name: string | null;
  type: PropertyType;
  status: PropertyStatus;
  thumbnailUrl: string | null;
  createdAt: Date;
};

export type GetHostPropertiesResult = {
  items: PropertyListItem[];
  hasNextPage: boolean;
  nextCursor: string | null;
};

export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString("base64url");
}

export function decodeCursor(cursor: string): { createdAt: Date; id: string } | null {
  if (cursor.length > 200) return null;
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf-8");
    const pipeIdx = decoded.indexOf("|");
    if (pipeIdx === -1) return null;
    const createdAtStr = decoded.slice(0, pipeIdx);
    const id = decoded.slice(pipeIdx + 1);
    const createdAt = new Date(createdAtStr);
    if (isNaN(createdAt.getTime()) || !id.trim()) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

export async function getHostProperties(input: {
  userId: string;
  locale: Locale;
  cursor?: string;
  pageSize?: number;
}): Promise<GetHostPropertiesResult> {
  const pageSize = input.pageSize ?? DEFAULT_PAGE_SIZE;
  const limit = pageSize + 1;

  const decoded = input.cursor ? decodeCursor(input.cursor) : null;

  // Sort: createdAt DESC, id ASC — UUID v4 tiebreaker must be ASC so gt/lt align with sort direction.
  const cursorCondition = decoded
    ? or(
        lt(properties.createdAt, decoded.createdAt),
        and(eq(properties.createdAt, decoded.createdAt), gt(properties.id, decoded.id))
      )
    : undefined;

  let rows: Array<{
    id: string;
    name: string | null;
    type: PropertyType;
    status: PropertyStatus;
    thumbnailUrl: string | null;
    createdAt: Date;
  }>;

  try {
    rows = await db
      .select({
        id: properties.id,
        name: propertyTranslations.name,
        type: properties.type,
        status: properties.status,
        thumbnailUrl: propertyPhotos.thumbnailUrl,
        createdAt: properties.createdAt,
      })
      .from(properties)
      .innerJoin(
        hostProfiles,
        and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, input.userId))
      )
      .leftJoin(
        propertyTranslations,
        and(
          eq(propertyTranslations.propertyId, properties.id),
          eq(propertyTranslations.locale, input.locale)
        )
      )
      .leftJoin(
        propertyPhotos,
        and(eq(propertyPhotos.propertyId, properties.id), eq(propertyPhotos.sortOrder, 0))
      )
      .where(cursorCondition)
      .orderBy(desc(properties.createdAt), asc(properties.id))
      .limit(limit);
  } catch (err) {
    logger.error(
      { err, userId: input.userId, cursor: input.cursor },
      "getHostProperties: DB query failed"
    );
    return { items: [], hasNextPage: false, nextCursor: null };
  }

  const hasNextPage = rows.length > pageSize;
  const items: PropertyListItem[] = hasNextPage ? rows.slice(0, -1) : rows;
  const lastItem = items[items.length - 1];

  return {
    items,
    hasNextPage,
    nextCursor: hasNextPage && lastItem ? encodeCursor(lastItem.createdAt, lastItem.id) : null,
  };
}
