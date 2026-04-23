import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockWhere, mockSelect, mockInnerJoin } = vi.hoisted(() => {
  const mockWhere = vi.fn();
  const mockInnerJoin = vi.fn();
  const self: Record<string, unknown> = {};
  self["from"] = vi.fn(() => self);
  self["innerJoin"] = mockInnerJoin.mockReturnValue(self);
  self["where"] = mockWhere;
  const mockSelect = vi.fn(() => self);
  return { mockWhere, mockSelect, mockInnerJoin };
});

vi.mock("@/shared/db", () => ({
  db: { select: mockSelect },
}));

import { getAvailability } from "../queries/get-availability";

const INPUT = {
  roomTypeId: "00000000-0000-0000-0000-000000000001",
  userId: "00000000-0000-0000-0000-000000000002",
  startDate: "2026-04-01",
  endDate: "2026-04-30",
};

describe("getAvailability", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns empty array when DB returns no rows", async () => {
    mockWhere.mockResolvedValue([]);
    const result = await getAvailability(INPUT);
    expect(result).toEqual([]);
  });

  it("returns rows with correct shape", async () => {
    const fakeRows = [
      { date: "2026-04-07", availableCount: 0, status: "available", source: "platform" },
      { date: "2026-04-08", availableCount: 2, status: "blocked", source: "platform" },
    ];
    mockWhere.mockResolvedValue(fakeRows);
    const result = await getAvailability(INPUT);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ date: "2026-04-07", status: "available" });
    expect(result[1]).toMatchObject({ date: "2026-04-08", status: "blocked" });
  });

  it("builds 3 innerJoins for full ownership chain (roomTypes, properties, hostProfiles)", async () => {
    mockWhere.mockResolvedValue([]);
    await getAvailability(INPUT);
    // 3 INNER JOINs: room_types → properties → host_profiles
    expect(mockInnerJoin).toHaveBeenCalledTimes(3);
  });

  it("returns empty array — propagates whatever DB returns", async () => {
    mockWhere.mockResolvedValue([]);
    const result = await getAvailability({
      ...INPUT,
      userId: "00000000-0000-0000-0000-000000000099",
    });
    expect(result).toEqual([]);
  });
});
