import { describe, it, expect } from "vitest";
import { GetAvailabilitySchema, UpdateAvailabilitySchema } from "../validators/availability";

const ROOM_TYPE_ID = "550e8400-e29b-41d4-a716-446655440000";
const USER_ID = "550e8400-e29b-41d4-a716-446655440001";

describe("GetAvailabilitySchema", () => {
  it("accepts a valid 30-day window", () => {
    expect(() =>
      GetAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        userId: USER_ID,
        startDate: "2026-04-01",
        endDate: "2026-04-30",
      })
    ).not.toThrow();
  });

  it("rejects when endDate is more than 90 days after startDate", () => {
    expect(() =>
      GetAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        userId: USER_ID,
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      })
    ).toThrow();
  });

  it("rejects a non-uuid roomTypeId", () => {
    expect(() =>
      GetAvailabilitySchema.parse({
        roomTypeId: "not-a-uuid",
        userId: USER_ID,
        startDate: "2026-04-01",
        endDate: "2026-04-30",
      })
    ).toThrow();
  });

  it("rejects an invalid date format", () => {
    expect(() =>
      GetAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        userId: USER_ID,
        startDate: "April 1, 2026",
        endDate: "2026-04-30",
      })
    ).toThrow();
  });
});

describe("UpdateAvailabilitySchema", () => {
  it("accepts dates within 365-day range", () => {
    expect(() =>
      UpdateAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        dates: ["2026-04-15", "2026-04-16", "2026-04-17"],
        status: "blocked",
      })
    ).not.toThrow();
  });

  it("rejects when date range exceeds 365 days", () => {
    expect(() =>
      UpdateAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        dates: ["2026-01-01", "2027-12-31"],
        status: "blocked",
      })
    ).toThrow();
  });

  it("rejects empty dates array", () => {
    expect(() =>
      UpdateAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        dates: [],
        status: "blocked",
      })
    ).toThrow();
  });

  it("rejects invalid status value", () => {
    expect(() =>
      UpdateAvailabilitySchema.parse({
        roomTypeId: ROOM_TYPE_ID,
        dates: ["2026-04-15"],
        status: "booked",
      })
    ).toThrow();
  });
});
