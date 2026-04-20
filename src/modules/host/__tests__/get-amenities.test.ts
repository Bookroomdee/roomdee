/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/shared/db", () => ({
  db: { select: vi.fn() },
}));
vi.mock("@/shared/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { db } from "@/shared/db";
import { logger } from "@/shared/lib/logger";
import { getAmenities } from "../queries/get-amenities";

const AMENITY_ROW = { id: "uuid-1", slug: "wifi", icon: "wifi", name: "Wi-Fi" };

describe("getAmenities", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns amenities with translations on happy path", async () => {
    // First call: innerJoin → 1 row; second call: count → 1
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({
            innerJoin: vi.fn().mockReturnValue({
              orderBy: vi.fn().mockResolvedValue([AMENITY_ROW]),
            }),
          }),
          innerJoin: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([AMENITY_ROW]),
          }),
          orderBy: vi.fn().mockResolvedValue([AMENITY_ROW]),
        }),
      } as any)
      .mockReturnValueOnce({
        from: vi.fn().mockResolvedValue([{ count: 1 }]),
      } as any);

    const result = await getAmenities("en");
    expect(result).toEqual([AMENITY_ROW]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("logs warn when some amenities have no translation for the locale", async () => {
    // innerJoin returns 1 row but total count is 2 → 1 amenity has no translation
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([AMENITY_ROW]),
          }),
        }),
      } as any)
      .mockReturnValueOnce({
        from: vi.fn().mockResolvedValue([{ count: 2 }]),
      } as any);

    const result = await getAmenities("th");
    expect(result).toEqual([AMENITY_ROW]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "th", returned: 1, total: 2 }),
      expect.stringContaining("no translation for this locale")
    );
  });

  it("returns empty array and logs warn when all amenities have no translation", async () => {
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([]),
          }),
        }),
      } as any)
      .mockReturnValueOnce({
        from: vi.fn().mockResolvedValue([{ count: 3 }]),
      } as any);

    const result = await getAmenities("en");
    expect(result).toEqual([]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("returns empty array and logs error when DB query throws", async () => {
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          orderBy: vi.fn().mockRejectedValue(new Error("DB timeout")),
        }),
      }),
    } as any);

    const result = await getAmenities("en");
    expect(result).toEqual([]);
    expect(logger.error).toHaveBeenCalledOnce();
  });
});
