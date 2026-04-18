/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/shared/db", () => ({
  db: { select: vi.fn(), transaction: vi.fn(), execute: vi.fn() },
}));
vi.mock("@/shared/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));
vi.mock("@/shared/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { db } from "@/shared/db";
import { getHostProfileOrThrow } from "../queries/get-host-profile-or-throw";

describe("getHostProfileOrThrow", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns id when host profile exists", async () => {
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([{ id: "host-123" }]),
      }),
    } as any);

    const result = await getHostProfileOrThrow("user-1");
    expect(result.id).toBe("host-123");
  });

  it("throws HOST_PROFILE_NOT_FOUND when missing", async () => {
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    } as any);

    await expect(getHostProfileOrThrow("user-1")).rejects.toThrow("HOST_PROFILE_NOT_FOUND");
  });
});
