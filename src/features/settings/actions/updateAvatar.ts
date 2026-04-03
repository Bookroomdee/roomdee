"use server";

import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { users } from "@/shared/db/schema";
import { ALLOWED_AVATAR_TYPES, MAX_AVATAR_SIZE } from "@/features/settings/validators/settings";
import { eq } from "drizzle-orm";

export type AvatarState = {
  success: boolean;
  avatarUrl?: string;
  error?: string;
};

function validateMagicBytes(buffer: ArrayBuffer): string | null {
  const bytes = new Uint8Array(buffer).slice(0, 8);
  for (const [mime, magic] of Object.entries(ALLOWED_AVATAR_TYPES)) {
    if (magic.every((b, i) => bytes[i] === b)) {
      return mime;
    }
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

  // Append cache-busting timestamp so the browser fetches the new image
  const avatarUrl = `${urlData.publicUrl}?t=${Date.now()}`;

  await db.update(users).set({ avatarUrl, updatedAt: new Date() }).where(eq(users.id, user.id));

  return { success: true, avatarUrl };
}
