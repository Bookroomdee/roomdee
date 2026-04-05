"use client";

import Image from "next/image";
import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { updateProfile } from "@/modules/settings/actions/updateProfile";
import { updateAvatar } from "@/modules/settings/actions/updateAvatar";
import type { ProfileState, AvatarState } from "@/modules/settings/types";

type Props = {
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
};

export function ProfileForm({ fullName, phone, avatarUrl }: Props) {
  const t = useTranslations("settings.profile");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(avatarUrl);

  const [profileState, profileAction, profilePending] = useActionState<ProfileState, FormData>(
    updateProfile,
    { success: false }
  );

  const [avatarState, avatarAction, avatarPending] = useActionState<AvatarState, FormData>(
    async (_prev: AvatarState, formData: FormData) => {
      const result = await updateAvatar(_prev, formData);
      if (result.success && result.avatarUrl) {
        setPreview(result.avatarUrl);
      }
      return result;
    },
    { success: false }
  );

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Client-side preview
    setPreview(URL.createObjectURL(file));

    // Submit avatar form
    const formData = new FormData();
    formData.set("avatar", file);
    avatarAction(formData);
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("title")}</h2>
      <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

      {/* Avatar */}
      <div className="mt-5 flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-gray-200"
          disabled={avatarPending}
        >
          {preview ? (
            <Image src={preview} alt={t("avatar")} className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-2xl text-gray-400">
              👤
            </span>
          )}
          {avatarPending && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            </div>
          )}
        </button>
        <div>
          <p className="text-sm font-medium text-gray-700">{t("avatar")}</p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-xs text-blue-600 hover:text-blue-700"
            disabled={avatarPending}
          >
            {t("uploadPhoto")}
          </button>
          {avatarState.error && <p className="text-xs text-red-600">{avatarState.error}</p>}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {/* Profile fields */}
      <form action={profileAction} className="mt-5 space-y-4">
        <div>
          <label htmlFor="fullName" className="block text-sm font-medium text-gray-700">
            {t("fullName")}
          </label>
          <input
            id="fullName"
            name="fullName"
            type="text"
            defaultValue={fullName}
            required
            maxLength={100}
            className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
          {profileState.fieldErrors?.fullName && (
            <p className="mt-1 text-xs text-red-600">{profileState.fieldErrors.fullName[0]}</p>
          )}
        </div>

        <div>
          <label htmlFor="phone" className="block text-sm font-medium text-gray-700">
            {t("phone")}
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            defaultValue={phone ?? ""}
            placeholder={t("phonePlaceholder")}
            className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
          {profileState.fieldErrors?.phone && (
            <p className="mt-1 text-xs text-red-600">{profileState.fieldErrors.phone[0]}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-3">
          {profileState.success && <p className="text-sm text-green-600">{t("saved")}</p>}
          {profileState.error && <p className="text-sm text-red-600">{profileState.error}</p>}
          <button
            type="submit"
            disabled={profilePending}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {profilePending ? "..." : t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}
