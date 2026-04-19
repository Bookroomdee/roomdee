import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockLimit, mockSelect } = vi.hoisted(() => {
  const mockLimit = vi.fn();
  const self: Record<string, unknown> = {};
  ["from", "innerJoin", "leftJoin", "where", "orderBy"].forEach((m) => {
    self[m] = vi.fn(() => self);
  });
  self["limit"] = mockLimit;
  const mockSelect = vi.fn(() => self);
  return { mockLimit, mockSelect };
});

vi.mock("@/shared/db", () => ({
  db: { select: mockSelect },
}));

import { encodeCursor, decodeCursor, getRoomTypes } from "../queries/get-room-types";

describe("encodeCursor / decodeCursor", () => {
  it("round-trips a valid cursor", () => {
    const cursor = encodeCursor(3, "abc-123");
    const decoded = decodeCursor(cursor);
    expect(decoded).toEqual({ sortOrder: 3, id: "abc-123" });
  });

  it("handles sortOrder = 0", () => {
    const cursor = encodeCursor(0, "uuid-000");
    const decoded = decodeCursor(cursor);
    expect(decoded).toEqual({ sortOrder: 0, id: "uuid-000" });
  });

  it("returns null for an invalid cursor string", () => {
    expect(decodeCursor("not-base64!!")).toBeNull();
  });

  it("returns null when cursor is missing the colon separator", () => {
    const bad = Buffer.from("noseparator").toString("base64url");
    expect(decodeCursor(bad)).toBeNull();
  });
});

describe("getRoomTypes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns empty result when DB returns no rows", async () => {
    mockLimit.mockResolvedValue([]);
    const result = await getRoomTypes({ propertyId: "prop-1", userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(0);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("returns items without hasNextPage when rows <= pageSize", async () => {
    const fakeRows = Array.from({ length: 5 }, (_, i) => ({
      id: `rt-${i}`,
      name: `Room ${i}`,
      maxGuests: 2,
      totalUnits: 1,
      sortOrder: i,
      thumbnailUrl: null,
      nightlyRate: "1200.00",
      currency: "THB",
    }));
    mockLimit.mockResolvedValue(fakeRows);
    const result = await getRoomTypes({ propertyId: "prop-1", userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(5);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("sets hasNextPage and nextCursor when DB returns pageSize + 1 rows", async () => {
    const fakeRows = Array.from({ length: 21 }, (_, i) => ({
      id: `rt-${i}`,
      name: `Room ${i}`,
      maxGuests: 2,
      totalUnits: 1,
      sortOrder: i,
      thumbnailUrl: null,
      nightlyRate: null,
      currency: null,
    }));
    mockLimit.mockResolvedValue(fakeRows);
    const result = await getRoomTypes({ propertyId: "prop-1", userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(20);
    expect(result.hasNextPage).toBe(true);
    expect(result.nextCursor).not.toBeNull();
    const decoded = decodeCursor(result.nextCursor!);
    expect(decoded).toEqual({ sortOrder: 19, id: "rt-19" });
  });

  it("returns items with null nightlyRate when pricing row is absent", async () => {
    mockLimit.mockResolvedValue([
      {
        id: "rt-0",
        name: "Standard",
        maxGuests: 2,
        totalUnits: 3,
        sortOrder: 0,
        thumbnailUrl: null,
        nightlyRate: null,
        currency: null,
      },
    ]);
    const result = await getRoomTypes({ propertyId: "prop-1", userId: "user-1", locale: "en" });
    expect(result.items[0]?.nightlyRate).toBeNull();
  });

  it("treats an invalid cursor as no cursor (falls back to first page)", async () => {
    // decodeCursor("INVALID!!") returns null → cursorCondition = undefined → full scan from start
    const fakeRows = Array.from({ length: 3 }, (_, i) => ({
      id: `rt-${i}`,
      name: `Room ${i}`,
      maxGuests: 2,
      totalUnits: 1,
      sortOrder: i,
      thumbnailUrl: null,
      nightlyRate: null,
      currency: null,
    }));
    mockLimit.mockResolvedValue(fakeRows);

    const result = await getRoomTypes({
      propertyId: "prop-1",
      userId: "user-1",
      locale: "en",
      cursor: "INVALID!!",
    });

    expect(result.items).toHaveLength(3);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });
});
