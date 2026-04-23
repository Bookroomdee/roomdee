import { sql, eq, and, count } from "drizzle-orm";
import { db } from "@/shared/db";
import { properties } from "@/shared/db/schema/property";
import { bookings } from "@/shared/db/schema/booking";
import { logger } from "@/shared/lib/logger";
import type { HostStats } from "../types";
import { getHostProfileOrThrow } from "./get-host-profile-or-throw";

export async function getHostStats(userId: string): Promise<HostStats> {
  // resolve hostProfileId via cached function — deduplicates if layout already resolved it
  let hostProfileId: string;
  try {
    ({ id: hostProfileId } = await getHostProfileOrThrow(userId));
  } catch (err) {
    // HOST_PROFILE_NOT_FOUND is expected for new hosts — return zeros
    // Any other error (DB down, network) should surface to the error boundary
    if (err instanceof Error && err.message === "HOST_PROFILE_NOT_FOUND") {
      return { totalProperties: 0, activeProperties: 0, pendingBookings: 0 };
    }
    logger.error({ err, userId }, "getHostStats: unexpected error resolving hostProfileId");
    throw err;
  }

  // Step 2: fetch property stats + pending bookings in parallel (2 DB round-trips, not 3)
  const [[statsRow], [pendingRow]] = await Promise.all([
    db
      .select({
        total: count(),
        active: sql<number>`count(*) filter (where ${properties.status} = 'active')`.mapWith(
          Number
        ),
      })
      .from(properties)
      .where(eq(properties.hostId, hostProfileId)),

    // JOIN ensures booking count is scoped to this host's properties — no platform-wide leak
    // Only pending_approval: bookings that require host action (pending_payment = guest's turn)
    db
      .select({ value: count() })
      .from(bookings)
      .innerJoin(properties, eq(bookings.propertyId, properties.id))
      .where(and(eq(properties.hostId, hostProfileId), eq(bookings.status, "pending_approval"))),
  ]);

  return {
    totalProperties: statsRow?.total ?? 0,
    activeProperties: statsRow?.active ?? 0,
    pendingBookings: pendingRow?.value ?? 0,
  };
}
