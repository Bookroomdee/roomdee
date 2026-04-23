import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/shared/db";
import { availability } from "@/shared/db/schema/availability";
import { roomTypes } from "@/shared/db/schema/room-type";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";

export type AvailabilityRow = {
  date: string;
  availableCount: number;
  status: "available" | "blocked";
  source: "platform" | "channex";
};

export async function getAvailability(input: {
  roomTypeId: string;
  userId: string;
  startDate: string;
  endDate: string;
}): Promise<AvailabilityRow[]> {
  return db
    .select({
      date: availability.date,
      availableCount: availability.availableCount,
      status: availability.status,
      source: availability.source,
    })
    .from(availability)
    .innerJoin(roomTypes, eq(roomTypes.id, availability.roomTypeId))
    .innerJoin(properties, eq(properties.id, roomTypes.propertyId))
    .innerJoin(
      hostProfiles,
      and(eq(hostProfiles.id, properties.hostId), eq(hostProfiles.userId, input.userId))
    )
    .where(
      and(
        eq(availability.roomTypeId, input.roomTypeId),
        gte(availability.date, input.startDate),
        lte(availability.date, input.endDate)
      )
    );
}
