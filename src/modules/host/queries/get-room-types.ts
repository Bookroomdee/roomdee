import { eq, and, gt, or, asc } from "drizzle-orm";
import { db } from "@/shared/db";
import { roomTypes, roomTypeTranslations, roomTypePhotos } from "@/shared/db/schema/room-type";
import { roomTypePricing } from "@/shared/db/schema/pricing";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import type { Locale } from "@/shared/types";

const DEFAULT_PAGE_SIZE = 20;

export type RoomTypeListItem = {
  id: string;
  name: string;
  maxGuests: number;
  totalUnits: number;
  sortOrder: number;
  thumbnailUrl: string | null;
  nightlyRate: string | null;
  currency: string | null;
};

export type GetRoomTypesResult = {
  items: RoomTypeListItem[];
  hasNextPage: boolean;
  nextCursor: string | null;
  // Prev navigation is intentionally omitted — use browser Back.
  // A full cursor stack would be needed for reliable multi-page backward nav.
};

export function encodeCursor(sortOrder: number, id: string): string {
  return Buffer.from(`${sortOrder}:${id}`).toString("base64url");
}

export function decodeCursor(cursor: string): { sortOrder: number; id: string } | null {
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf-8");
    const colonIdx = decoded.indexOf(":");
    if (colonIdx === -1) return null;
    const sortOrderStr = decoded.slice(0, colonIdx);
    const id = decoded.slice(colonIdx + 1);
    const sortOrder = parseInt(sortOrderStr, 10);
    if (isNaN(sortOrder) || !id.trim()) return null;
    return { sortOrder, id };
  } catch {
    return null;
  }
}

export async function getRoomTypes(input: {
  propertyId: string;
  userId: string;
  locale: Locale;
  cursor?: string;
  pageSize?: number;
}): Promise<GetRoomTypesResult> {
  const pageSize = input.pageSize ?? DEFAULT_PAGE_SIZE;
  const limit = pageSize + 1;

  const decoded = input.cursor ? decodeCursor(input.cursor) : null;

  const cursorCondition = decoded
    ? or(
        gt(roomTypes.sortOrder, decoded.sortOrder),
        and(eq(roomTypes.sortOrder, decoded.sortOrder), gt(roomTypes.id, decoded.id))
      )
    : undefined;

  const rows = await db
    .select({
      id: roomTypes.id,
      name: roomTypeTranslations.name,
      maxGuests: roomTypes.maxGuests,
      totalUnits: roomTypes.totalUnits,
      sortOrder: roomTypes.sortOrder,
      thumbnailUrl: roomTypePhotos.thumbnailUrl,
      nightlyRate: roomTypePricing.nightlyRate,
      currency: roomTypePricing.currency,
    })
    .from(roomTypes)
    .innerJoin(
      roomTypeTranslations,
      and(
        eq(roomTypeTranslations.roomTypeId, roomTypes.id),
        eq(roomTypeTranslations.locale, input.locale)
      )
    )
    .leftJoin(
      roomTypePhotos,
      and(eq(roomTypePhotos.roomTypeId, roomTypes.id), eq(roomTypePhotos.sortOrder, 0))
    )
    .leftJoin(roomTypePricing, eq(roomTypePricing.roomTypeId, roomTypes.id))
    .innerJoin(properties, eq(properties.id, roomTypes.propertyId))
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, input.userId))
    )
    .where(and(eq(roomTypes.propertyId, input.propertyId), cursorCondition))
    .orderBy(asc(roomTypes.sortOrder), asc(roomTypes.id))
    .limit(limit);

  const hasNextPage = rows.length > pageSize;
  // Explicit annotation instead of `as` cast — TypeScript verifies the shape.
  const items: RoomTypeListItem[] = hasNextPage ? rows.slice(0, -1) : rows;
  const lastItem = items[items.length - 1];

  return {
    items,
    hasNextPage,
    nextCursor: hasNextPage && lastItem ? encodeCursor(lastItem.sortOrder, lastItem.id) : null,
  };
}
