/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/shared/db", () => ({
  db: { select: vi.fn(), insert: vi.fn() },
}));
vi.mock("@/shared/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));
vi.mock("@/shared/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/shared/middleware/rate-limit", () => ({
  rateLimit: vi.fn(),
}));

import { db } from "@/shared/db";
import { createClient } from "@/shared/lib/supabase/server";
import { rateLimit } from "@/shared/middleware/rate-limit";
import { getPropertyPhotoSignedUrl } from "../actions/get-property-photo-signed-url";
import { savePropertyPhoto } from "../actions/save-property-photo";

const PROPERTY_ID = "550e8400-e29b-41d4-a716-446655440000";
const USER_ID = "660e8400-e29b-41d4-a716-446655440000";

function mockAuth(userId: string | null = USER_ID) {
  vi.mocked(createClient).mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: userId ? { id: userId } : null },
        error: userId ? null : new Error("no session"),
      }),
    },
    storage: {
      from: vi.fn().mockReturnValue({
        createSignedUploadUrl: vi.fn().mockResolvedValue({
          data: { signedUrl: "https://signed.url/upload", path: "some/path" },
          error: null,
        }),
      }),
    },
  } as any);
}

function mockOwnership(found = true) {
  vi.mocked(db.select).mockReturnValue({
    from: vi.fn().mockReturnValue({
      innerJoin: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(found ? [{ propertyId: PROPERTY_ID }] : []),
      }),
    }),
  } as any);
}

describe("getPropertyPhotoSignedUrl", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns INVALID_PROPERTY_ID for non-UUID propertyId", async () => {
    const result = await getPropertyPhotoSignedUrl("not-a-uuid", "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "INVALID_PROPERTY_ID" });
  });

  it("returns UNAUTHORIZED when not authenticated", async () => {
    mockAuth(null);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "UNAUTHORIZED" });
  });

  it("returns RATE_LIMITED when rate limit exceeded", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: false } as any);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "RATE_LIMITED" });
  });

  it("returns INVALID_MIME_TYPE for disallowed MIME", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/gif", 1000);
    expect(result).toEqual({ success: false, error: "INVALID_MIME_TYPE" });
  });

  it("returns FILE_TOO_LARGE when size exceeds 10MB", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 11 * 1024 * 1024);
    expect(result).toEqual({ success: false, error: "FILE_TOO_LARGE" });
  });

  it("returns PROPERTY_NOT_FOUND when property does not belong to host", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    mockOwnership(false);
    // also mock photo count select
    vi.mocked(db.select).mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    } as any);

    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "PROPERTY_NOT_FOUND" });
  });

  it("returns signed URL on success", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    // ownership check
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([{ propertyId: PROPERTY_ID }]),
          }),
        }),
      } as any)
      // photo count check
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([{ count: 0 }]),
        }),
      } as any);

    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toMatchObject({
      success: true,
      signedUrl: expect.any(String),
      storagePath: expect.any(String),
    });
  });
});

describe("savePropertyPhoto", () => {
  beforeEach(() => vi.clearAllMocks());

  const VALID_STORAGE_PATH = `property-photos/${USER_ID}/${PROPERTY_ID}/photo.jpg`;
  const VALID_INPUT = {
    propertyId: PROPERTY_ID,
    storagePath: VALID_STORAGE_PATH,
    url: "https://example.com/photo.jpg",
    sortOrder: 0,
  };

  it("returns UNAUTHORIZED when not authenticated", async () => {
    mockAuth(null);
    const result = await savePropertyPhoto(VALID_INPUT);
    expect(result).toEqual({ success: false, error: "UNAUTHORIZED" });
  });

  it("returns INVALID_INPUT on bad input", async () => {
    mockAuth();
    const result = await savePropertyPhoto({
      propertyId: "bad",
      storagePath: "",
      url: "not-url",
      sortOrder: -1,
    });
    expect(result).toEqual({ success: false, error: "INVALID_INPUT" });
  });

  it("returns PROPERTY_NOT_FOUND when property not owned by host", async () => {
    mockAuth();
    mockOwnership(false);
    const result = await savePropertyPhoto(VALID_INPUT);
    expect(result).toEqual({ success: false, error: "PROPERTY_NOT_FOUND" });
  });

  it("returns INVALID_STORAGE_PATH when path prefix does not match user/propertyId", async () => {
    mockAuth();
    mockOwnership(true);
    const result = await savePropertyPhoto({
      ...VALID_INPUT,
      storagePath: `property-photos/other-user/${PROPERTY_ID}/photo.jpg`,
    });
    expect(result).toEqual({ success: false, error: "INVALID_STORAGE_PATH" });
  });

  it("returns success and inserts photo on valid input", async () => {
    mockAuth();
    mockOwnership(true);
    vi.mocked(db.insert).mockReturnValue({
      values: vi.fn().mockResolvedValue([]),
    } as any);

    const result = await savePropertyPhoto(VALID_INPUT);
    expect(result).toEqual({ success: true });
    expect(db.insert).toHaveBeenCalledOnce();
  });
});
