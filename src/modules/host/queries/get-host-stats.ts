import { eq, and, inArray, count } from "drizzle-orm";
import { db } from "@/shared/db";
import { properties } from "@/shared/db/schema/property";
import { bookings } from "@/shared/db/schema/booking";
import { hostProfiles } from "@/shared/db/schema/user";
import type { HostStats } from "../types";

export async function getHostStats(userId: string): Promise<HostStats> {
  // Step 1: resolve hostProfile.id from userId — never trust client-sent IDs
  const profileRows = await db
    .select({ id: hostProfiles.id })
    .from(hostProfiles)
    .where(eq(hostProfiles.userId, userId));

  if (profileRows.length === 0 || !profileRows[0]) {
    return { totalProperties: 0, activeProperties: 0, pendingBookings: 0 };
  }
  const hostProfileId = profileRows[0].id;

  // Step 2: fetch property stats + pending bookings in parallel
  const [ownedProperties, pendingRow] = await Promise.all([
    db
      .select({ id: properties.id, status: properties.status })
      .from(properties)
      .where(eq(properties.hostId, hostProfileId)),

    // JOIN ensures booking count is scoped to this host's properties — no platform-wide leak
    db
      .select({ value: count() })
      .from(bookings)
      .innerJoin(properties, eq(bookings.propertyId, properties.id))
      .where(
        and(
          eq(properties.hostId, hostProfileId),
          inArray(bookings.status, ["pending_approval", "pending_payment"])
        )
      ),
  ]);

  return {
    totalProperties: ownedProperties.length,
    activeProperties: ownedProperties.filter((p) => p.status === "active").length,
    pendingBookings: pendingRow[0]?.value ?? 0,
  };
}
