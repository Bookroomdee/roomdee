import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockWhere, mockSelect } = vi.hoisted(() => {
  const mockWhere = vi.fn();
  const self: Record<string, unknown> = {};
  ["from", "innerJoin", "where"].forEach((m) => {
    self[m] = vi.fn(() => self);
  });
  self["where"] = mockWhere;
  const mockSelect = vi.fn(() => self);
  return { mockWhere, mockSelect };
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

  it("returns empty array when ownership chain fails (DB returns nothing)", async () => {
    mockWhere.mockResolvedValue([]);
    const result = await getAvailability({
      ...INPUT,
      userId: "00000000-0000-0000-0000-000000000099",
    });
    expect(result).toEqual([]);
  });
});
