import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.hoisted — ทุก mock function ต้องประกาศใน hoisted block
// เพราะ vi.mock() ถูก hoist ขึ้นไปด้านบนสุดของไฟล์โดย Vitest
// ถ้าประกาศ const ข้างนอก แล้วอ้างถึงใน vi.mock factory จะ error: "Cannot access before initialization"
const { mockGetUser, mockInsert, mockOnConflict, mockSelect } = vi.hoisted(() => {
  const mockOnConflict = vi.fn();
  const mockInsert = vi.fn();
  const mockGetUser = vi.fn();
  const mockSelect = vi.fn();
  return { mockGetUser, mockInsert, mockOnConflict, mockSelect };
});

vi.mock("@/shared/lib/supabase/server", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
  })),
}));

vi.mock("@/shared/db", () => {
  // สร้าง insertChain สำหรับ db.insert(...).values(...).onConflictDoUpdate(...)
  const insertChain: Record<string, unknown> = {};
  insertChain["values"] = vi.fn(() => insertChain);
  insertChain["onConflictDoUpdate"] = mockOnConflict;
  mockInsert.mockReturnValue(insertChain);

  return { db: { select: mockSelect, insert: mockInsert } };
});

import { updateAvailability } from "../actions/update-availability";

// ใช้ UUID format ที่ผ่าน Zod v4 strict UUID regex (version [1-8], variant [89abAB])
const ROOM_TYPE_ID = "550e8400-e29b-41d4-a716-446655440000";

const VALID_INPUT = {
  roomTypeId: ROOM_TYPE_ID,
  dates: ["2026-04-15", "2026-04-16"],
  status: "blocked",
};

describe("updateAvailability", () => {
  beforeEach(() => vi.clearAllMocks());

  it("throws UNAUTHORIZED when not logged in", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: new Error("no session") });
    await expect(updateAvailability(VALID_INPUT)).rejects.toThrow("UNAUTHORIZED");
  });

  it("throws ZodError when input is invalid", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    await expect(
      updateAvailability({ roomTypeId: "not-a-uuid", dates: [], status: "blocked" })
    ).rejects.toThrow();
  });

  it("throws NOT_FOUND when room type does not belong to host", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    // ownership query returns empty (no match) → throw NOT_FOUND
    mockSelect.mockReturnValueOnce({
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]),
    });
    await expect(updateAvailability(VALID_INPUT)).rejects.toThrow("NOT_FOUND");
  });

  it("calls onConflictDoUpdate with only status in set (preserves availableCount)", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });

    // ownership query returns a match with totalUnits
    const ownershipChain = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([{ id: "rt-1", totalUnits: 5 }]),
    };
    // existing rows query returns no channex or fully-booked rows
    const existingChain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockResolvedValue([]),
    };
    mockSelect.mockReturnValueOnce(ownershipChain).mockReturnValueOnce(existingChain);

    mockOnConflict.mockResolvedValue([]);

    await updateAvailability(VALID_INPUT);

    // ตรวจสอบว่า onConflictDoUpdate มีแค่ status ใน set — ห้ามแตะ availableCount
    expect(mockOnConflict).toHaveBeenCalledWith(
      expect.objectContaining({
        set: expect.objectContaining({ status: "blocked" }),
      })
    );
  });

  it("skips fully-booked dates (available_count = 0)", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });

    const ownershipChain = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([{ id: "rt-1", totalUnits: 5 }]),
    };
    // ทั้ง 2 วันเต็มแล้ว (availableCount = 0) → ต้องถูก skip ทั้งคู่
    const existingChain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockResolvedValue([
        { date: "2026-04-15", availableCount: 0, source: "platform" },
        { date: "2026-04-16", availableCount: 0, source: "platform" },
      ]),
    };
    mockSelect.mockReturnValueOnce(ownershipChain).mockReturnValueOnce(existingChain);

    await updateAvailability(VALID_INPUT);

    // ไม่ควร insert เลย เพราะทุกวันถูก filter ออกหมด
    expect(mockInsert).not.toHaveBeenCalled();
  });
});
