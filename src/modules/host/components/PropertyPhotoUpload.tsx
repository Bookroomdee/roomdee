"use client";

import { useRef, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import imageCompression from "browser-image-compression";
import { getPropertyPhotoSignedUrl } from "@/modules/host/actions/get-property-photo-signed-url";
import { savePropertyPhoto } from "@/modules/host/actions/save-property-photo";
import { deletePropertyPhoto } from "@/modules/host/actions/delete-property-photo";
import { clientEnv } from "@/config/env.client";

export type UploadedPhoto = {
  id: string; // stable client UUID — never changes; used as React key + UI filter
  dbId?: string; // DB row UUID — set after savePropertyPhoto; undefined until then
  file?: File; // optional — restored photos from DB have no File object
  preview: string; // blob URL for new uploads, "" for restored photos (private bucket)
  status: "pending" | "uploading" | "done" | "error";
  storagePath?: string;
  url?: string;
  error?: string;
  sortOrder: number;
};

type PhotosUpdater = (prev: UploadedPhoto[]) => UploadedPhoto[];

type Props = {
  propertyId: string;
  photos: UploadedPhoto[];
  // Accepts a functional updater to avoid stale-closure race conditions during parallel uploads
  onPhotosChange: (updater: PhotosUpdater) => void;
};

const MAX_PHOTOS = 20;
const ALLOWED_MIMES = ["image/jpeg", "image/png", "image/webp"];

export function PropertyPhotoUpload({ propertyId, photos, onPhotosChange }: Props) {
  const t = useTranslations("host.createProperty");
  const inputRef = useRef<HTMLInputElement>(null);
  const [droppedWarning, setDroppedWarning] = useState(false);

  useEffect(() => {
    if (!droppedWarning) return;
    const id = setTimeout(() => setDroppedWarning(false), 4000);
    return () => clearTimeout(id);
  }, [droppedWarning]);

  // Functional update pattern: each parallel upload reads the *latest* photos state,
  // not the snapshot captured at the time uploadSinglePhoto was called
  const updatePhoto = useCallback(
    (id: string, patch: Partial<UploadedPhoto>) => {
      onPhotosChange((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    },
    [onPhotosChange]
  );

  async function uploadSinglePhoto(photo: UploadedPhoto): Promise<void> {
    if (!photo.file) return; // restored photos from DB — no File object, skip re-upload
    updatePhoto(photo.id, { status: "uploading" });
    try {
      if (!ALLOWED_MIMES.includes(photo.file.type)) {
        updatePhoto(photo.id, { status: "error", error: t("errors.invalidFileType") });
        return;
      }
      if (photo.file.size > 10 * 1024 * 1024) {
        updatePhoto(photo.id, { status: "error", error: t("errors.fileTooLarge") });
        return;
      }

      // EXIF strip + compress
      const compressed = await imageCompression(photo.file, {
        maxSizeMB: 8,
        maxWidthOrHeight: 2000,
        useWebWorker: true,
        fileType: photo.file.type as "image/jpeg" | "image/png" | "image/webp",
      });

      const urlResult = await getPropertyPhotoSignedUrl(
        propertyId,
        compressed.type,
        compressed.size
      );
      if (!urlResult.success) {
        updatePhoto(photo.id, { status: "error", error: urlResult.error });
        return;
      }
      const { signedUrl, storagePath } = urlResult;

      const uploadRes = await fetch(signedUrl, {
        method: "PUT",
        body: compressed,
        headers: { "Content-Type": compressed.type },
      });
      if (!uploadRes.ok) {
        updatePhoto(photo.id, { status: "error", error: t("errors.uploadFailed") });
        return;
      }

      // Authenticated private-bucket reference URL (storagePath includes bucket prefix)
      const storedUrl = `${clientEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/authenticated/${storagePath}`;

      const saveResult = await savePropertyPhoto({
        propertyId,
        storagePath,
        url: storedUrl,
        sortOrder: photo.sortOrder,
      });
      if (!saveResult.success) {
        updatePhoto(photo.id, { status: "error", error: t("errors.uploadFailed") });
        return;
      }

      // Set dbId to DB row UUID — id stays as stable client UUID (never swapped)
      onPhotosChange((prev) =>
        prev.map((p) =>
          p.id === photo.id
            ? { ...p, dbId: saveResult.photoId, status: "done", storagePath, url: storedUrl }
            : p
        )
      );
    } catch (err) {
      console.error("[PropertyPhotoUpload] uploadSinglePhoto failed", err);
      updatePhoto(photo.id, { status: "error", error: t("errors.generic") });
    }
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files) return;
    const allFiles = Array.from(files);

    // Pre-generate IDs and blob URLs before the updater — these don't depend on state
    const candidates = allFiles.map((file) => ({
      id: crypto.randomUUID(),
      file,
      preview: URL.createObjectURL(file),
    }));

    let photosToUpload: UploadedPhoto[] = [];

    onPhotosChange((prev) => {
      const remaining = MAX_PHOTOS - prev.length;
      if (remaining <= 0) {
        // All dropped — will notify below
        return prev;
      }
      const accepted = candidates.slice(0, remaining);
      const dropped = candidates.length - accepted.length;
      if (dropped > 0) setDroppedWarning(true);
      photosToUpload = accepted.map((c, i) => ({
        ...c,
        status: "pending" as const,
        sortOrder: prev.length + i, // uses latest prev.length, not stale snapshot
      }));
      return [...prev, ...photosToUpload];
    });

    // Notify if all files were dropped (remaining was 0 before updater ran)
    if (photosToUpload.length === 0 && candidates.length > 0) setDroppedWarning(true);

    await Promise.allSettled(photosToUpload.map((p) => uploadSinglePhoto({ ...p })));
  }

  function removePhoto(id: string) {
    const photo = photos.find((p) => p.id === id); // safe: id is stable client UUID, never swapped
    if (!photo) return;

    if (photo.preview?.startsWith("blob:")) URL.revokeObjectURL(photo.preview);

    // Optimistic removal — remove from UI immediately
    onPhotosChange((prev) => prev.filter((p) => p.id !== id));

    // Use dbId (DB row UUID) for server delete — avoids stale client UUID race condition
    if (photo.storagePath && photo.dbId) {
      deletePropertyPhoto(photo.dbId);
    }
  }

  // Track latest photos in a ref so unmount cleanup sees current list, not the stale mount-time closure
  const photosRef = useRef<UploadedPhoto[]>(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Revoke all blob URLs on unmount to free browser memory (FIND-007 / NEW-A5)
  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => {
        if (p.preview?.startsWith("blob:")) URL.revokeObjectURL(p.preview);
      });
    };
  }, []);

  return (
    <div className="space-y-4">
      {droppedWarning && <p className="text-sm text-amber-600">{t("photos.maxPhotos")}</p>}
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFilesSelected(e.dataTransfer.files);
        }}
        className="flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-gray-300 p-8 text-center hover:border-blue-400"
      >
        <p className="text-sm text-gray-500">{t("photos.dragHint")}</p>
        <p className="text-xs text-gray-400 mt-1">{t("photos.hint")}</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => handleFilesSelected(e.target.files)}
        />
      </div>

      {photos.length > 0 && (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="relative aspect-square rounded-md overflow-hidden border"
            >
              {photo.preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- blob: URLs not supported by next/image
                <img
                  src={photo.preview}
                  alt={`Property photo ${photo.sortOrder + 1}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center bg-gray-100">
                  <svg
                    className="h-8 w-8 text-gray-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 18h16.5M3.75 6h16.5"
                    />
                  </svg>
                </div>
              )}

              {photo.status === "uploading" && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                </div>
              )}
              {photo.status === "error" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-red-500/80 p-2">
                  <p className="text-xs text-white text-center">{photo.error}</p>
                  <button
                    type="button"
                    onClick={() => uploadSinglePhoto(photo)}
                    className="mt-1 text-xs text-white underline"
                  >
                    {t("photos.retry")}
                  </button>
                </div>
              )}
              {photo.status === "done" && (
                <div className="absolute top-1 right-1 rounded-full bg-green-500 p-0.5">
                  <svg
                    className="h-3 w-3 text-white"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={3}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
              )}

              <button
                type="button"
                onClick={() => removePhoto(photo.id)}
                className="absolute bottom-1 right-1 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
              >
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-gray-400">
        {photos.length} / {MAX_PHOTOS} photos
      </p>
    </div>
  );
}
