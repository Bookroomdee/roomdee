import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockLimit, mockSelect, mockWhere } = vi.hoisted(() => {
  const mockLimit = vi.fn();
  const mockWhere = vi.fn();
  const self: Record<string, unknown> = {};
  ["from", "innerJoin", "leftJoin", "orderBy"].forEach((m) => {
    self[m] = vi.fn(() => self);
  });
  self["where"] = mockWhere.mockReturnValue(self);
  self["limit"] = mockLimit;
  const mockSelect = vi.fn(() => self);
  return { mockLimit, mockSelect, mockWhere };
});

vi.mock("@/shared/db", () => ({
  db: { select: mockSelect },
}));

vi.mock("@/shared/lib/logger", () => ({
  logger: { error: vi.fn() },
}));

import { encodeCursor, decodeCursor, getHostProperties } from "../queries/get-host-properties";

describe("encodeCursor / decodeCursor", () => {
  it("round-trips a valid cursor", () => {
    const date = new Date("2026-04-20T10:00:00.000Z");
    const cursor = encodeCursor(date, "prop-abc-123");
    const decoded = decodeCursor(cursor);
    expect(decoded).toEqual({ createdAt: date, id: "prop-abc-123" });
  });

  it("returns null for an invalid cursor string", () => {
    expect(decodeCursor("not-valid!!")).toBeNull();
  });

  it("returns null when cursor is missing the pipe separator", () => {
    const bad = Buffer.from("noseparator").toString("base64url");
    expect(decodeCursor(bad)).toBeNull();
  });

  it("returns null when createdAt part is not a valid date", () => {
    const bad = Buffer.from("not-a-date|uuid-here").toString("base64url");
    expect(decodeCursor(bad)).toBeNull();
  });

  it("returns null when cursor exceeds 200 chars (DoS guard)", () => {
    expect(decodeCursor("a".repeat(201))).toBeNull();
  });
});

describe("getHostProperties", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns empty result when DB returns no rows", async () => {
    mockLimit.mockResolvedValue([]);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(0);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("returns all items when rows count <= pageSize", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    const fakeRows = Array.from({ length: 5 }, (_, i) => ({
      id: `prop-${i}`,
      name: `Property ${i}`,
      type: "hotel" as const,
      status: "active" as const,
      thumbnailUrl: null,
      createdAt: now,
    }));
    mockLimit.mockResolvedValue(fakeRows);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(5);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("sets hasNextPage and nextCursor when DB returns pageSize + 1 rows", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    const fakeRows = Array.from({ length: 21 }, (_, i) => ({
      id: `prop-${i}`,
      name: `Property ${i}`,
      type: "condo" as const,
      status: "draft" as const,
      thumbnailUrl: "https://example.supabase.co/photo.webp",
      createdAt: now,
    }));
    mockLimit.mockResolvedValue(fakeRows);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(20);
    expect(result.hasNextPage).toBe(true);
    expect(result.nextCursor).not.toBeNull();
  });

  it("returns null name when translation row is missing for the requested locale", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    mockLimit.mockResolvedValue([
      {
        id: "prop-no-trans",
        name: null,
        type: "hotel",
        status: "draft",
        thumbnailUrl: null,
        createdAt: now,
      },
    ]);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items[0].name).toBeNull();
  });

  it("returns null thumbnailUrl when no photos exist for the property", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    mockLimit.mockResolvedValue([
      {
        id: "prop-no-photo",
        name: "My Resort",
        type: "resort",
        status: "pending_review",
        thumbnailUrl: null,
        createdAt: now,
      },
    ]);
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items[0].thumbnailUrl).toBeNull();
  });

  it("respects a custom pageSize", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    const fakeRows = Array.from({ length: 6 }, (_, i) => ({
      id: `prop-${i}`,
      name: `Property ${i}`,
      type: "hotel" as const,
      status: "active" as const,
      thumbnailUrl: null,
      createdAt: now,
    }));
    mockLimit.mockResolvedValue(fakeRows);
    const result = await getHostProperties({ userId: "user-1", locale: "en", pageSize: 5 });
    expect(result.items).toHaveLength(5);
    expect(result.hasNextPage).toBe(true);
  });

  it("passes undefined to where() when no cursor is given (first page)", async () => {
    mockLimit.mockResolvedValue([]);
    await getHostProperties({ userId: "user-1", locale: "en" });
    expect(mockWhere).toHaveBeenCalledWith(undefined);
  });

  it("passes a non-undefined condition to where() when a valid cursor is given", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    mockLimit.mockResolvedValue([]);
    const cursor = encodeCursor(now, "prop-abc");
    await getHostProperties({ userId: "user-1", locale: "en", cursor });
    const condition = mockWhere.mock.calls[0][0];
    expect(condition).toBeDefined();
  });

  it("returns empty result when cursor points past the last page", async () => {
    const cursor = encodeCursor(new Date("2026-01-01T00:00:00.000Z"), "prop-oldest");
    mockLimit.mockResolvedValue([]);
    const result = await getHostProperties({ userId: "user-1", locale: "en", cursor });
    expect(result.items).toHaveLength(0);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("returns empty result when DB throws (graceful degradation)", async () => {
    mockLimit.mockRejectedValue(new Error("connection timeout"));
    const result = await getHostProperties({ userId: "user-1", locale: "en" });
    expect(result.items).toHaveLength(0);
    expect(result.hasNextPage).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("treats a malformed cursor as first page (graceful fallback)", async () => {
    const now = new Date("2026-04-20T10:00:00.000Z");
    mockLimit.mockResolvedValue([
      {
        id: "prop-0",
        name: "Property 0",
        type: "hotel" as const,
        status: "active" as const,
        thumbnailUrl: null,
        createdAt: now,
      },
    ]);
    const result = await getHostProperties({ userId: "user-1", locale: "en", cursor: "INVALID!!" });
    expect(result.items).toHaveLength(1);
    expect(result.hasNextPage).toBe(false);
  });
});
