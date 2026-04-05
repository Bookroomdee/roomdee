"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users } from "@/shared/db/schema";
import {
  ALLOWED_AVATAR_TYPES,
  WEBP_RIFF_HEADER,
  WEBP_MARKER,
  MAX_AVATAR_SIZE,
  MAX_AVATAR_DIMENSION,
} from "@/modules/settings/validators/settings";
import { eq } from "drizzle-orm";
import type { AvatarState } from "@/modules/settings/types";

function validateMagicBytes(buffer: ArrayBuffer): string | null {
  const bytes = new Uint8Array(buffer);

  // Check JPEG and PNG
  for (const [mime, magic] of Object.entries(ALLOWED_AVATAR_TYPES)) {
    if (magic.every((b, i) => bytes[i] === b)) {
      return mime;
    }
  }

  // Check WebP: RIFF header (bytes 0-3) + WEBP marker (bytes 8-11)
  if (
    WEBP_RIFF_HEADER.every((b, i) => bytes[i] === b) &&
    WEBP_MARKER.every((b, i) => bytes[i + 8] === b)
  ) {
    return "image/webp";
  }

  return null;
}

function getImageDimensions(
  buffer: ArrayBuffer,
  mime: string
): { width: number; height: number } | null {
  const bytes = new Uint8Array(buffer);

  if (mime === "image/png") {
    // PNG: width at bytes 16-19, height at bytes 20-23 (big-endian)
    if (bytes.length < 24) return null;
    const width = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
    const height = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
    return { width, height };
  }

  if (mime === "image/jpeg") {
    // JPEG: scan for SOF0/SOF2 markers (0xFFC0/0xFFC2)
    let offset = 2;
    while (offset < bytes.length - 9) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      if (marker === 0xc0 || marker === 0xc2) {
        const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
        const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
        return { width, height };
      }
      const segmentLength = (bytes[offset + 2] << 8) | bytes[offset + 3];
      offset += 2 + segmentLength;
    }
    return null;
  }

  if (mime === "image/webp") {
    // WebP VP8: check for VP8 chunk at byte 12
    if (bytes.length < 30) return null;
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8 ") {
      // Lossy: dimensions at bytes 26-29
      const width = ((bytes[27] << 8) | bytes[26]) & 0x3fff;
      const height = ((bytes[29] << 8) | bytes[28]) & 0x3fff;
      return { width, height };
    }
    if (chunk === "VP8L") {
      // Lossless: dimensions encoded in 4 bytes starting at byte 21
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { width, height };
    }
    // VP8X (extended): dimensions at bytes 24-29
    if (chunk === "VP8X" && bytes.length >= 30) {
      const width = ((bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) & 0xffffff) + 1;
      const height = ((bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) & 0xffffff) + 1;
      return { width, height };
    }
    return null;
  }

  return null;
}

export async function updateAvatar(
  _prevState: AvatarState,
  formData: FormData
): Promise<AvatarState> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Not authenticated" };
  }

  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "No file provided" };
  }

  if (file.size > MAX_AVATAR_SIZE) {
    return { success: false, error: "File must be under 5MB" };
  }

  const buffer = await file.arrayBuffer();
  const detectedMime = validateMagicBytes(buffer);

  if (!detectedMime) {
    return { success: false, error: "File must be JPEG, PNG, or WebP" };
  }

  // Validate image dimensions
  const dimensions = getImageDimensions(buffer, detectedMime);
  if (
    dimensions &&
    (dimensions.width > MAX_AVATAR_DIMENSION || dimensions.height > MAX_AVATAR_DIMENSION)
  ) {
    return {
      success: false,
      error: `Image must be ${MAX_AVATAR_DIMENSION}x${MAX_AVATAR_DIMENSION} pixels or smaller`,
    };
  }

  const ext = detectedMime.split("/")[1];
  const filePath = `${user.id}.${ext}`;

  const { error: uploadError } = await supabase.storage.from("avatars").upload(filePath, buffer, {
    contentType: detectedMime,
    upsert: true,
  });

  if (uploadError) {
    return { success: false, error: "Upload failed. Please try again." };
  }

  const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(filePath);
  const avatarUrl = urlData.publicUrl;

  try {
    // Remove avatar before updating
    for (const ext of ["jpg", "jpeg", "png", "webp"]) {
      await supabase.storage.from("avatars").remove([`${user.id}.${ext}`]);
    }
    await db.update(users).set({ avatarUrl, updatedAt: new Date() }).where(eq(users.id, user.id));
  } catch {
    return { success: false, error: "Failed to save avatar" };
  }

  // Return URL with cache-busting param for the client (not stored in DB)
  return { success: true, avatarUrl: `${avatarUrl}?t=${Date.now()}` };
}
