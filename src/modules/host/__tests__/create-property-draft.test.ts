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
import { createClient } from "@/shared/lib/supabase/server";
import { getHostProfileOrThrow } from "../queries/get-host-profile-or-throw";
import { createPropertyDraft } from "../actions/create-property-draft";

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

const VALID_INPUT = {
  type: "hotel",
  bookingMode: "instant",
  paymentPolicy: "full_upfront",
  cancellationPolicy: "flexible",
  petFriendly: false,
  latitude: 13.7563,
  longitude: 100.5018,
  translations: {
    th: {
      name: "โรงแรม",
      description: "คำอธิบาย",
      address: "123 ถนน",
      city: "กรุงเทพ",
      province: "กรุงเทพมหานคร",
    },
    en: {
      name: "Hotel",
      description: "Desc",
      address: "123 St",
      city: "Bangkok",
      province: "Bangkok",
    },
  },
  amenityIds: [],
};

describe("createPropertyDraft", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns fieldErrors on invalid input", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
    } as any);

    const result = await createPropertyDraft({ type: "invalid" });
    expect(result).toMatchObject({ success: false, fieldErrors: expect.any(Object) });
  });

  it("returns error when not authenticated", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: {
        getUser: vi
          .fn()
          .mockResolvedValue({ data: { user: null }, error: new Error("no session") }),
      },
    } as any);

    const result = await createPropertyDraft(VALID_INPUT);
    expect(result).toMatchObject({ success: false });
  });

  it("returns HOST_PROFILE_NOT_FOUND when user has no host profile", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
    } as any);
    // getHostProfileOrThrow uses db.select — empty result triggers throw
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    } as any);

    const result = await createPropertyDraft(VALID_INPUT);
    expect(result).toMatchObject({
      success: false,
      fieldErrors: { _root: ["HOST_PROFILE_NOT_FOUND"] },
    });
  });

  it("returns DRAFT_FAILED when db.transaction throws", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
    } as any);
    // getHostProfileOrThrow succeeds
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([{ id: "host-1" }]),
      }),
    } as any);
    vi.mocked(db.transaction).mockRejectedValue(new Error("DB timeout"));

    const result = await createPropertyDraft(VALID_INPUT);
    expect(result).toMatchObject({
      success: false,
      fieldErrors: { _root: ["DRAFT_FAILED"] },
    });
  });

  it("returns error when amenity IDs do not exist in DB", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
    } as any);
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([{ id: "host-1" }]) }),
      } as any)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }),
      } as any);

    const result = await createPropertyDraft({
      ...VALID_INPUT,
      amenityIds: ["550e8400-e29b-41d4-a716-446655440000"],
    });
    expect(result).toMatchObject({
      success: false,
      fieldErrors: { amenityIds: expect.any(Array) },
    });
  });

  it("returns propertyId on success", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }) },
    } as any);
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([{ id: "host-1" }]) }),
    } as any);

    const mockTx = {
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "prop-999" }]),
        }),
      }),
      execute: vi.fn().mockResolvedValue([]),
    };
    vi.mocked(db.transaction).mockImplementation(async (fn: any) => fn(mockTx));

    const result = await createPropertyDraft(VALID_INPUT);
    expect(result).toEqual({ success: true, propertyId: "prop-999" });
  });
});
