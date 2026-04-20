import { z } from "zod";
import {
  PROPERTY_TYPES,
  BOOKING_MODES,
  PAYMENT_POLICIES,
  CANCELLATION_POLICIES,
} from "@/shared/types";

const bilingualFieldSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().min(1).max(5000),
  address: z.string().min(1).max(500),
  city: z.string().min(1).max(100),
  province: z.string().min(1).max(100),
});

export const createPropertyDraftSchema = z.object({
  type: z.enum(PROPERTY_TYPES),
  bookingMode: z.enum(BOOKING_MODES),
  paymentPolicy: z.enum(PAYMENT_POLICIES),
  cancellationPolicy: z.enum(CANCELLATION_POLICIES),
  petFriendly: z.boolean(),
  // z.number() NOT z.coerce.number() — coerce silently turns null → 0 (Gulf of Guinea bug).
  // Server Action receives lat/lng as JSON numbers (never strings), so coercion adds no value.
  // Null lat/lng must fail validation; the wizard enforces location before step 5.
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  translations: z.object({
    th: bilingualFieldSchema,
    en: bilingualFieldSchema,
  }),
  amenityIds: z.array(z.string().uuid()),
});

export const photoSignedUrlSchema = z.object({
  propertyId: z.string().uuid(),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  fileSizeBytes: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
});

export const savePropertyPhotoSchema = z.object({
  propertyId: z.string().uuid(),
  storagePath: z.string().min(1),
  url: z.string().url(),
  sortOrder: z.number().int().min(0),
});

export type CreatePropertyDraftInput = z.infer<typeof createPropertyDraftSchema>;
export type PhotoSignedUrlInput = z.infer<typeof photoSignedUrlSchema>;
export type SavePropertyPhotoInput = z.infer<typeof savePropertyPhotoSchema>;
