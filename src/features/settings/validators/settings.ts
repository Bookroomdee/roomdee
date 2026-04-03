import { z } from "zod";
import { LOCALES, CURRENCIES } from "@/shared/types";

export const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Full name is required")
    .max(100, "Full name must be 100 characters or less")
    .regex(/^[^<>]*$/, "Full name contains invalid characters"),
  phone: z
    .string()
    .trim()
    .transform((val) => val.replace(/[^\d+\s()-]/g, ""))
    .pipe(z.string().regex(/^\+?[\d\s()-]{7,20}$/, "Invalid phone number format"))
    .optional()
    .or(z.literal("")),
});

export const preferencesSchema = z.object({
  preferredLocale: z.enum(LOCALES),
  preferredCurrency: z.enum(CURRENCIES),
});

export const notificationsSchema = z.object({
  bookingConfirmations: z.coerce.boolean(),
  messages: z.coerce.boolean(),
  promotions: z.coerce.boolean(),
});

export const deleteAccountSchema = z.object({
  confirmEmail: z.string().email("Please enter a valid email"),
});

// Allowed avatar MIME types by magic bytes
export const ALLOWED_AVATAR_TYPES = {
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  "image/webp": [0x52, 0x49, 0x46, 0x46], // RIFF header
} as const;

export const MAX_AVATAR_SIZE = 5 * 1024 * 1024; // 5MB
export const MAX_AVATAR_DIMENSION = 2048;
