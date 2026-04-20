"use client";

import { useState, useRef, useEffect } from "react";
import { useTranslations } from "next-intl";
import { createPropertyDraft } from "@/modules/host/actions/create-property-draft";
import { getPropertyPhotos } from "@/modules/host/actions/get-property-photos";
import { PropertyPhotoUpload, type UploadedPhoto } from "../PropertyPhotoUpload";
import type { PropertyFormData } from "../PropertyForm";

type PhotosUpdater = (prev: UploadedPhoto[]) => UploadedPhoto[];

type Props = {
  formData: PropertyFormData;
  propertyId: string | null;
  setPropertyId: (id: string | null) => void;
  photos: UploadedPhoto[];
  onPhotosChange: (updater: PhotosUpdater) => void;
  onNext: () => void;
  onBack: () => void;
};

export function PhotoStep({
  formData,
  propertyId,
  setPropertyId,
  photos,
  onPhotosChange,
  onNext,
  onBack,
}: Props) {
  const t = useTranslations("host.createProperty");
  const [isCreatingDraft, setIsCreatingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  // useRef tracks in-flight draft creation synchronously — useState batches updates so two rapid
  // clicks both pass the `if (propertyId) return` check before state commits.
  const isCreatingRef = useRef(false);

  // On reload, photos state is lost (File objects can't serialize to localStorage).
  // Fetch existing photos from DB so user doesn't re-upload → duplicate files in Storage.
  useEffect(() => {
    if (!propertyId) return;
    let cancelled = false;

    getPropertyPhotos(propertyId).then((result) => {
      if (cancelled) return;
      // FIND-002: stale propertyId (property deleted from DB) — reset so ensureDraftCreated creates fresh
      if (!result.success) {
        if (result.error === "NOT_FOUND") setPropertyId(null);
        return;
      }
      if (result.photos.length === 0) return;
      // Type predicate narrows signedUrl from string|null to string — avoids `as string` cast
      type PhotoWithUrl = (typeof result.photos)[number] & { signedUrl: string };
      const restored: UploadedPhoto[] = result.photos
        .filter((p): p is PhotoWithUrl => p.signedUrl !== null)
        .map((p) => ({
          id: p.id,
          dbId: p.id, // restored photos: id IS the DB UUID, set dbId so removePhoto can delete
          preview: p.signedUrl, // narrowed to string by type predicate; 1hr signed read URL
          status: "done" as const,
          storagePath: p.storagePath,
          url: p.url,
          sortOrder: p.sortOrder,
        }));
      // Only restore if photos still empty — don't overwrite in-progress uploads
      onPhotosChange((prev) => (prev.length > 0 ? prev : restored));
    });

    return () => {
      cancelled = true;
    };
  }, [propertyId, onPhotosChange]); // onPhotosChange is now stable via useCallback in PropertyForm

  async function ensureDraftCreated(): Promise<string | null> {
    if (propertyId) return propertyId;
    if (isCreatingRef.current) return null;

    isCreatingRef.current = true;
    setIsCreatingDraft(true);
    setDraftError(null);
    try {
      const result = await createPropertyDraft({
        type: formData.type,
        bookingMode: formData.bookingMode,
        paymentPolicy: formData.paymentPolicy,
        cancellationPolicy: formData.cancellationPolicy,
        petFriendly: formData.petFriendly,
        latitude: formData.latitude,
        longitude: formData.longitude,
        translations: formData.translations,
        amenityIds: formData.amenityIds,
      });

      if (!result.success) {
        setDraftError(t("errors.draftFailed"));
        return null;
      }
      setPropertyId(result.propertyId);
      return result.propertyId;
    } finally {
      isCreatingRef.current = false;
      setIsCreatingDraft(false);
    }
  }

  const doneCount = photos.filter((p) => p.status === "done").length;
  const isUploading = photos.some((p) => p.status === "uploading");
  const canProceed = doneCount > 0 && !isUploading;

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("steps.photos")}</h2>
      <p className="text-sm text-gray-500">{t("photos.hint")}</p>

      {isCreatingDraft && (
        <div className="rounded-md bg-blue-50 p-3 text-sm text-blue-700">
          {t("photos.preparing")}
        </div>
      )}

      {draftError && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{draftError}</div>
      )}

      {/* Before propertyId exists: show placeholder that triggers draft creation on click.
          After propertyId exists: show the real upload component.
          Never render both — it causes duplicate upload UIs and state conflicts. */}
      {!propertyId ? (
        <div
          onClick={async () => {
            await ensureDraftCreated();
          }}
          className="flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-gray-300 p-8 text-center hover:border-blue-400"
        >
          <p className="text-sm text-gray-500">{t("photos.dragHint")}</p>
          <p className="text-xs text-gray-400 mt-1">{t("photos.hint")}</p>
        </div>
      ) : (
        <PropertyPhotoUpload
          propertyId={propertyId}
          photos={photos}
          onPhotosChange={onPhotosChange}
        />
      )}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={isCreatingDraft}
          className="flex-1 rounded-md border border-gray-300 py-2 text-sm disabled:opacity-50"
        >
          {t("navigation.back")}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!canProceed}
          className="flex-1 rounded-md bg-blue-600 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {t("navigation.next")}
        </button>
      </div>
    </div>
  );
}
