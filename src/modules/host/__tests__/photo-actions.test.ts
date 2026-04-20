/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/shared/db", () => ({
  db: { select: vi.fn(), insert: vi.fn(), delete: vi.fn() },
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
vi.mock("@/config/env.client", () => ({
  clientEnv: { NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co" },
}));

import { db } from "@/shared/db";
import { createClient } from "@/shared/lib/supabase/server";
import { rateLimit } from "@/shared/middleware/rate-limit";
import { getPropertyPhotoSignedUrl } from "../actions/get-property-photo-signed-url";
import { savePropertyPhoto } from "../actions/save-property-photo";
import { deletePropertyPhoto } from "../actions/delete-property-photo";
import { getPropertyPhotos } from "../actions/get-property-photos";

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

// ─── helpers for deletePropertyPhoto tests ───────────────────────────────────

let removeMock: ReturnType<typeof vi.fn>;

function mockAuthForDelete(userId: string | null = USER_ID) {
  removeMock = vi.fn();
  vi.mocked(createClient).mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: userId ? { id: userId } : null },
        error: userId ? null : new Error("no session"),
      }),
    },
    storage: {
      from: vi.fn().mockReturnValue({ remove: removeMock }),
    },
  } as any);
}

// deletePropertyPhoto SELECT uses TWO innerJoins (propertyPhotos → properties → hostProfiles)
function mockPhotoOwnership(storagePath: string, found = true) {
  vi.mocked(db.select).mockReturnValue({
    from: vi.fn().mockReturnValue({
      innerJoin: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue(found ? [{ storagePath }] : []),
        }),
      }),
    }),
  } as any);
}

function mockStorageRemoveSuccess() {
  removeMock.mockResolvedValue({ error: null });
}

function mockStorageRemoveError(message: string) {
  removeMock.mockResolvedValue({ error: new Error(message) });
}

// ─── helpers for getPropertyPhotos tests ─────────────────────────────────────

let createSignedUrlsMock: ReturnType<typeof vi.fn>;

function mockAuthForGetPhotos(userId: string | null = USER_ID) {
  createSignedUrlsMock = vi.fn();
  vi.mocked(createClient).mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: userId ? { id: userId } : null },
        error: userId ? null : new Error("no session"),
      }),
    },
    storage: {
      from: vi.fn().mockReturnValue({ createSignedUrls: createSignedUrlsMock }),
    },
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

  it("returns INVALID_INPUT for disallowed MIME", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/gif", 1000);
    expect(result).toEqual({ success: false, error: "INVALID_INPUT" });
  });

  it("returns INVALID_INPUT when size exceeds 10MB", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 11 * 1024 * 1024);
    expect(result).toEqual({ success: false, error: "INVALID_INPUT" });
  });

  it("returns PROPERTY_NOT_FOUND when property does not belong to host", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    mockOwnership(false);

    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "PROPERTY_NOT_FOUND" });
  });

  it("returns DB_ERROR when ownership check throws", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockRejectedValue(new Error("DB timeout")),
        }),
      }),
    } as any);

    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "DB_ERROR" });
  });

  it("returns MAX_PHOTOS_REACHED when photo count is at cap", async () => {
    mockAuth();
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    // ownership check succeeds
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([{ propertyId: PROPERTY_ID }]),
          }),
        }),
      } as any)
      // count check returns 20 (cap)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([{ count: 20 }]),
        }),
      } as any);

    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "MAX_PHOTOS_REACHED" });
  });

  it("returns SIGNED_URL_FAILED when Storage.createSignedUploadUrl errors", async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: USER_ID } },
          error: null,
        }),
      },
      storage: {
        from: vi.fn().mockReturnValue({
          createSignedUploadUrl: vi.fn().mockResolvedValue({
            data: null,
            error: new Error("storage error"),
          }),
        }),
      },
    } as any);
    vi.mocked(rateLimit).mockResolvedValue({ success: true } as any);
    // ownership check succeeds
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([{ propertyId: PROPERTY_ID }]),
          }),
        }),
      } as any)
      // count check: 0 photos
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([{ count: 0 }]),
        }),
      } as any);

    const result = await getPropertyPhotoSignedUrl(PROPERTY_ID, "image/jpeg", 1000);
    expect(result).toEqual({ success: false, error: "SIGNED_URL_FAILED" });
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

  it("returns success with photoId on valid input", async () => {
    mockAuth();
    mockOwnership(true);
    vi.mocked(db.insert).mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ photoId: "photo-db-uuid-123" }]),
      }),
    } as any);

    const result = await savePropertyPhoto(VALID_INPUT);
    expect(result).toEqual({ success: true, photoId: "photo-db-uuid-123" });
    expect(db.insert).toHaveBeenCalledOnce();
  });

  it("returns DB_INSERT_FAILED when DB insert throws", async () => {
    mockAuth();
    mockOwnership(true);
    vi.mocked(db.insert).mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockRejectedValue(new Error("DB timeout")),
      }),
    } as any);

    const result = await savePropertyPhoto(VALID_INPUT);
    expect(result).toEqual({ success: false, error: "DB_INSERT_FAILED" });
  });

  it("returns INSERT_FAILED when db.insert returns empty array", async () => {
    mockAuth();
    mockOwnership(true);
    vi.mocked(db.insert).mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([]), // empty array → no row inserted
      }),
    } as any);

    const result = await savePropertyPhoto(VALID_INPUT);
    expect(result).toEqual({ success: false, error: "INSERT_FAILED" });
  });
});

describe("deletePropertyPhoto", () => {
  const PHOTO_ID = "550e8400-e29b-41d4-a716-446655440001";
  const STORAGE_PATH = `property-photos/${USER_ID}/${PROPERTY_ID}/photo.jpg`;

  beforeEach(() => vi.clearAllMocks());

  it("returns INVALID_PHOTO_ID for non-UUID input", async () => {
    const result = await deletePropertyPhoto("not-a-uuid");
    expect(result).toEqual({ success: false, error: "INVALID_PHOTO_ID" });
  });

  it("returns UNAUTHORIZED when not logged in", async () => {
    mockAuthForDelete(null);
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: false, error: "UNAUTHORIZED" });
  });

  it("returns DB_ERROR when ownership check throws", async () => {
    mockAuthForDelete();
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockRejectedValue(new Error("DB timeout")),
          }),
        }),
      }),
    } as any);

    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: false, error: "DB_ERROR" });
    expect(removeMock).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND for another user's photo (IDOR prevention)", async () => {
    mockAuthForDelete();
    mockPhotoOwnership(STORAGE_PATH, false);
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: false, error: "NOT_FOUND" });
    expect(removeMock).not.toHaveBeenCalled();
  });

  it("returns STORAGE_DELETE_FAILED when Storage.remove errors", async () => {
    mockAuthForDelete();
    mockPhotoOwnership(STORAGE_PATH);
    mockStorageRemoveError("RLS violation");
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: false, error: "STORAGE_DELETE_FAILED" });
    expect(vi.mocked(db.delete)).not.toHaveBeenCalled();
  });

  it("returns DB_DELETE_FAILED when db.delete throws after Storage succeeds", async () => {
    mockAuthForDelete();
    mockPhotoOwnership(STORAGE_PATH);
    mockStorageRemoveSuccess();
    vi.mocked(db.delete).mockReturnValue({
      where: vi.fn().mockRejectedValue(new Error("DB timeout")),
    } as any);
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: false, error: "DB_DELETE_FAILED" });
  });

  it("returns success and calls both Storage.remove and db.delete", async () => {
    mockAuthForDelete();
    mockPhotoOwnership(STORAGE_PATH);
    mockStorageRemoveSuccess();
    vi.mocked(db.delete).mockReturnValue({
      where: vi.fn().mockResolvedValue(undefined),
    } as any);
    const result = await deletePropertyPhoto(PHOTO_ID);
    expect(result).toEqual({ success: true });
    expect(removeMock).toHaveBeenCalledWith([STORAGE_PATH]);
  });
});

describe("getPropertyPhotos", () => {
  const PHOTO_ROW = {
    id: "550e8400-e29b-41d4-a716-446655440002",
    storagePath: `property-photos/${USER_ID}/${PROPERTY_ID}/photo.jpg`,
    url: "https://example.com/photo.jpg",
    sortOrder: 0,
  };

  beforeEach(() => vi.clearAllMocks());

  it("returns INVALID_PROPERTY_ID for non-UUID input", async () => {
    const result = await getPropertyPhotos("not-a-uuid");
    expect(result).toEqual({ success: false, error: "INVALID_PROPERTY_ID" });
  });

  it("returns UNAUTHORIZED when not authenticated", async () => {
    mockAuthForGetPhotos(null);
    const result = await getPropertyPhotos(PROPERTY_ID);
    expect(result).toEqual({ success: false, error: "UNAUTHORIZED" });
  });

  it("returns NOT_FOUND when property does not belong to host", async () => {
    mockAuthForGetPhotos();
    // ownership check returns empty
    vi.mocked(db.select).mockReturnValue({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    } as any);
    const result = await getPropertyPhotos(PROPERTY_ID);
    expect(result).toEqual({ success: false, error: "NOT_FOUND" });
  });

  it("returns DB_ERROR when photos fetch throws after ownership succeeds", async () => {
    mockAuthForGetPhotos();
    vi.mocked(db.select)
      // First call: ownership check succeeds
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]),
          }),
        }),
      } as any)
      // Second call: photos fetch throws
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockRejectedValue(new Error("DB timeout")),
          }),
        }),
      } as any);

    const result = await getPropertyPhotos(PROPERTY_ID);
    expect(result).toEqual({ success: false, error: "DB_ERROR" });
  });

  it("returns empty photos array when property has no photos", async () => {
    mockAuthForGetPhotos();
    // ownership check succeeds
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]),
          }),
        }),
      } as any)
      // photos query returns empty
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([]),
          }),
        }),
      } as any);

    const result = await getPropertyPhotos(PROPERTY_ID);
    expect(result).toEqual({ success: true, photos: [] });
    expect(createSignedUrlsMock).not.toHaveBeenCalled();
  });

  it("returns SIGNED_URL_FAILED when createSignedUrls errors", async () => {
    mockAuthForGetPhotos();
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]),
          }),
        }),
      } as any)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([PHOTO_ROW]),
          }),
        }),
      } as any);

    createSignedUrlsMock.mockResolvedValue({ data: null, error: new Error("storage error") });

    const result = await getPropertyPhotos(PROPERTY_ID);
    expect(result).toEqual({ success: false, error: "SIGNED_URL_FAILED" });
  });

  it("returns photos with signedUrl on success", async () => {
    mockAuthForGetPhotos();
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]),
          }),
        }),
      } as any)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([PHOTO_ROW]),
          }),
        }),
      } as any);

    createSignedUrlsMock.mockResolvedValue({
      data: [{ signedUrl: "https://signed.url/photo.jpg" }],
      error: null,
    });

    const result = await getPropertyPhotos(PROPERTY_ID);
    expect(result).toMatchObject({
      success: true,
      photos: [
        {
          id: PHOTO_ROW.id,
          storagePath: PHOTO_ROW.storagePath,
          sortOrder: 0,
          signedUrl: "https://signed.url/photo.jpg",
        },
      ],
    });
  });

  it("returns signedUrl: null when createSignedUrls returns undefined for a path", async () => {
    mockAuthForGetPhotos();
    vi.mocked(db.select)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]),
          }),
        }),
      } as any)
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([PHOTO_ROW]),
          }),
        }),
      } as any);

    // Supabase returns an array with undefined for failed paths (not an error)
    createSignedUrlsMock.mockResolvedValue({ data: [{ signedUrl: undefined }], error: null });

    const result = await getPropertyPhotos(PROPERTY_ID);
    expect(result).toMatchObject({
      success: true,
      photos: [{ id: PHOTO_ROW.id, signedUrl: null }],
    });
  });
});
