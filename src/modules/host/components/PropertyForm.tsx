"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslations } from "next-intl";
import { z } from "zod";
import type {
  PropertyType,
  BookingMode,
  PaymentPolicy,
  CancellationPolicy,
  Locale,
} from "@/shared/types";
import { BasicInfoStep } from "./steps/BasicInfoStep";
import { BilingualContentStep } from "./steps/BilingualContentStep";
import { LocationStep } from "./steps/LocationStep";
import { AmenitiesStep } from "./steps/AmenitiesStep";
import { PhotoStep } from "./steps/PhotoStep";
import { ReviewStep } from "./steps/ReviewStep";
import type { AmenityWithTranslation } from "@/modules/host/queries/get-amenities";
import type { UploadedPhoto } from "./PropertyPhotoUpload";

export type BilingualFields = {
  name: string;
  description: string;
  address: string;
  city: string;
  province: string;
};

export type PropertyFormData = {
  type: PropertyType | "";
  bookingMode: BookingMode | "";
  paymentPolicy: PaymentPolicy | "";
  cancellationPolicy: CancellationPolicy | "";
  petFriendly: boolean;
  translations: { th: BilingualFields; en: BilingualFields };
  latitude: number | null;
  longitude: number | null;
  amenityIds: string[];
};

const EMPTY_BILINGUAL: BilingualFields = {
  name: "",
  description: "",
  address: "",
  city: "",
  province: "",
};
const DEFAULT_FORM: PropertyFormData = {
  type: "",
  bookingMode: "",
  paymentPolicy: "",
  cancellationPolicy: "",
  petFriendly: false,
  translations: { th: { ...EMPTY_BILINGUAL }, en: { ...EMPTY_BILINGUAL } },
  latitude: null,
  longitude: null,
  amenityIds: [],
};

const STORAGE_KEY = "property-draft-form";
// module-level constant — increment to invalidate stale localStorage drafts on schema changes
const DRAFT_VERSION = "1";

type Props = { amenities: AmenityWithTranslation[]; locale: Locale };

export function PropertyForm({ amenities, locale }: Props) {
  const t = useTranslations("host.createProperty");
  const [step, setStep] = useState(1);
  // Always start with DEFAULT_FORM so server and client render the same HTML (no hydration mismatch).
  // The lazy-initializer pattern with typeof window guard causes hydration mismatch because
  // server renders DEFAULT_FORM but client sees localStorage data on first render.
  const [formData, setFormData] = useState<PropertyFormData>(DEFAULT_FORM);
  const [propertyId, setPropertyId] = useState<string | null>(null);
  // Lifted from PhotoStep so photos survive step transitions (Back from Review → Photos)
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  // Track latest photos in a ref so the unmount cleanup sees the current list, not the stale closure.
  // Blob URL cleanup lives here (not in PropertyPhotoUpload) so step transitions don't revoke URLs
  // that are still needed while the user navigates back and forth between steps 5 and 6.
  const photosRef = useRef<UploadedPhoto[]>([]);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => {
        if (p.preview?.startsWith("blob:")) URL.revokeObjectURL(p.preview);
      });
    };
  }, []);

  // Restore from localStorage after hydration — runs client-only, after first render completes.
  // Must be useEffect (not lazy initializer) so SSR and first client render both use DEFAULT_FORM.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (parsed.__version !== DRAFT_VERSION) {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      if (typeof parsed.type !== "undefined" && typeof parsed.bookingMode !== "undefined") {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { __version: _, propertyId: savedPropertyId, ...formFields } = parsed;
        // Safe: single-run effect (deps=[]), client-only localStorage restore after hydration.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setFormData(formFields as PropertyFormData);
        // Restore propertyId so re-entering step 5 after reload doesn't create a duplicate draft

        if (
          typeof savedPropertyId === "string" &&
          z.string().uuid().safeParse(savedPropertyId).success
        ) {
          setPropertyId(savedPropertyId);
        }
      }
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  // Persist on every change — include propertyId so page reload on step 5 restores draft ID
  // and ensureDraftCreated() skips creating a second property row.
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...formData, propertyId, __version: DRAFT_VERSION })
      );
    } catch {
      /* ignore — storage full or private browsing */
    }
  }, [formData, propertyId]);

  const updateField = useCallback(
    <K extends keyof PropertyFormData>(key: K, value: PropertyFormData[K]) => {
      setFormData((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const updateTranslation = useCallback(
    (lang: "th" | "en", field: keyof BilingualFields, value: string) => {
      setFormData((prev) => ({
        ...prev,
        translations: {
          ...prev.translations,
          [lang]: { ...prev.translations[lang], [field]: value },
        },
      }));
    },
    []
  );

  const clearDraft = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  const handlePhotosChange = useCallback(
    (updater: (prev: UploadedPhoto[]) => UploadedPhoto[]) => {
      setPhotos(updater);
    },
    [] // setPhotos is stable — safe empty deps
  );

  // i18n step labels — must NOT be hardcoded English (Thai users see Thai UI)
  const STEP_LABELS = [
    t("steps.basicInfo"),
    t("steps.content"),
    t("steps.location"),
    t("steps.amenities"),
    t("steps.photos"),
    t("steps.review"),
  ];

  const stepProps = { formData, updateField, updateTranslation };

  function renderCurrentStep() {
    switch (step) {
      case 1:
        return <BasicInfoStep {...stepProps} onNext={() => setStep(2)} />;
      case 2:
        return (
          <BilingualContentStep
            {...stepProps}
            onNext={() => setStep(3)}
            onBack={() => setStep(1)}
          />
        );
      case 3:
        return <LocationStep {...stepProps} onNext={() => setStep(4)} onBack={() => setStep(2)} />;
      case 4:
        return (
          <AmenitiesStep
            {...stepProps}
            amenities={amenities}
            locale={locale}
            onNext={() => setStep(5)}
            onBack={() => setStep(3)}
          />
        );
      case 5:
        return (
          <PhotoStep
            formData={formData}
            propertyId={propertyId}
            setPropertyId={setPropertyId}
            photos={photos}
            onPhotosChange={handlePhotosChange}
            onNext={() => {
              if (!propertyId) return;
              setStep(6);
            }}
            onBack={() => setStep(4)}
          />
        );
      case 6:
        return propertyId ? (
          <ReviewStep
            formData={formData}
            propertyId={propertyId}
            amenities={amenities}
            locale={locale}
            clearDraft={clearDraft}
            onBack={() => setStep(5)}
          />
        ) : null;
      default:
        return null;
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      {/* Step progress bar */}
      <div className="mb-8 flex items-center">
        {STEP_LABELS.map((label, i) => (
          <div key={label} className="flex items-center">
            <div className="flex flex-col items-center">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                  i + 1 === step
                    ? "bg-blue-600 text-white"
                    : i + 1 < step
                      ? "bg-green-500 text-white"
                      : "bg-gray-200 text-gray-500"
                }`}
              >
                {i + 1 < step ? "✓" : i + 1}
              </div>
              <span className="mt-1 hidden text-xs text-gray-500 sm:block">{label}</span>
            </div>
            {i < STEP_LABELS.length - 1 && (
              <div className={`mx-1 h-0.5 w-8 ${i + 1 < step ? "bg-green-500" : "bg-gray-200"}`} />
            )}
          </div>
        ))}
      </div>

      {renderCurrentStep()}
    </div>
  );
}
