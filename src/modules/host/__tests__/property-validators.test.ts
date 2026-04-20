import { describe, it, expect } from "vitest";
import {
  createPropertyDraftSchema,
  photoSignedUrlSchema,
  savePropertyPhotoSchema,
} from "../validators/property";

const validDraft = {
  type: "hotel" as const,
  bookingMode: "instant" as const,
  paymentPolicy: "full_upfront" as const,
  cancellationPolicy: "flexible" as const,
  petFriendly: false,
  latitude: 13.7563,
  longitude: 100.5018,
  translations: {
    th: {
      name: "โรงแรมทดสอบ",
      description: "คำอธิบาย",
      address: "123 ถนน",
      city: "กรุงเทพ",
      province: "กรุงเทพมหานคร",
    },
    en: {
      name: "Test Hotel",
      description: "Desc",
      address: "123 St",
      city: "Bangkok",
      province: "Bangkok",
    },
  },
  amenityIds: [],
};

describe("createPropertyDraftSchema", () => {
  it("accepts valid input", () => {
    expect(createPropertyDraftSchema.safeParse(validDraft).success).toBe(true);
  });

  it("rejects invalid property type", () => {
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, type: "mansion" }).success).toBe(
      false
    );
  });

  it("rejects null latitude (must not coerce null → 0)", () => {
    // z.number() (not z.coerce) — null must fail, not silently become 0 (Gulf of Guinea bug)
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, latitude: null }).success).toBe(
      false
    );
  });

  it("rejects string latitude (must be a number on the wire, not a string)", () => {
    expect(
      createPropertyDraftSchema.safeParse({ ...validDraft, latitude: "13.7563" }).success
    ).toBe(false);
  });

  it("rejects latitude > 90", () => {
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, latitude: 91 }).success).toBe(
      false
    );
  });

  it("rejects longitude > 180", () => {
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, longitude: 181 }).success).toBe(
      false
    );
  });

  it("rejects empty translation name", () => {
    const bad = {
      ...validDraft,
      translations: { ...validDraft.translations, en: { ...validDraft.translations.en, name: "" } },
    };
    expect(createPropertyDraftSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects name longer than 200 chars", () => {
    const bad = {
      ...validDraft,
      translations: {
        ...validDraft.translations,
        en: { ...validDraft.translations.en, name: "a".repeat(201) },
      },
    };
    expect(createPropertyDraftSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects description longer than 5000 chars", () => {
    const bad = {
      ...validDraft,
      translations: {
        ...validDraft.translations,
        en: { ...validDraft.translations.en, description: "a".repeat(5001) },
      },
    };
    expect(createPropertyDraftSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects address longer than 500 chars", () => {
    const bad = {
      ...validDraft,
      translations: {
        ...validDraft.translations,
        en: { ...validDraft.translations.en, address: "a".repeat(501) },
      },
    };
    expect(createPropertyDraftSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects city longer than 100 chars", () => {
    const bad = {
      ...validDraft,
      translations: {
        ...validDraft.translations,
        en: { ...validDraft.translations.en, city: "a".repeat(101) },
      },
    };
    expect(createPropertyDraftSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects province longer than 100 chars", () => {
    const bad = {
      ...validDraft,
      translations: {
        ...validDraft.translations,
        en: { ...validDraft.translations.en, province: "a".repeat(101) },
      },
    };
    expect(createPropertyDraftSchema.safeParse(bad).success).toBe(false);
  });

  it("accepts empty amenityIds", () => {
    expect(createPropertyDraftSchema.safeParse({ ...validDraft, amenityIds: [] }).success).toBe(
      true
    );
  });

  it("rejects non-uuid in amenityIds", () => {
    expect(
      createPropertyDraftSchema.safeParse({ ...validDraft, amenityIds: ["not-a-uuid"] }).success
    ).toBe(false);
  });
});

describe("photoSignedUrlSchema", () => {
  const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

  it("accepts valid jpeg", () => {
    expect(
      photoSignedUrlSchema.safeParse({
        propertyId: VALID_UUID,
        mimeType: "image/jpeg",
        fileSizeBytes: 1024,
      }).success
    ).toBe(true);
  });

  it("rejects file over 10MB", () => {
    expect(
      photoSignedUrlSchema.safeParse({
        propertyId: VALID_UUID,
        mimeType: "image/jpeg",
        fileSizeBytes: 11 * 1024 * 1024,
      }).success
    ).toBe(false);
  });

  it("rejects gif MIME type", () => {
    expect(
      photoSignedUrlSchema.safeParse({
        propertyId: VALID_UUID,
        mimeType: "image/gif",
        fileSizeBytes: 1024,
      }).success
    ).toBe(false);
  });
});

describe("savePropertyPhotoSchema", () => {
  const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

  it("accepts valid input", () => {
    expect(
      savePropertyPhotoSchema.safeParse({
        propertyId: VALID_UUID,
        storagePath: "property-photos/user/prop/abc.jpg",
        url: "https://example.com/photo.jpg",
        sortOrder: 0,
      }).success
    ).toBe(true);
  });

  it("rejects negative sortOrder", () => {
    expect(
      savePropertyPhotoSchema.safeParse({
        propertyId: VALID_UUID,
        storagePath: "path",
        url: "https://example.com/photo.jpg",
        sortOrder: -1,
      }).success
    ).toBe(false);
  });
});
