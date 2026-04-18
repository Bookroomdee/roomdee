"use client";

import { useTranslations } from "next-intl";
import { AmenitiesPicker } from "../AmenitiesPicker";
import type { PropertyFormData } from "../PropertyForm";
import type { AmenityWithTranslation } from "@/modules/host/queries/get-amenities";
import type { Locale } from "@/shared/types";

type Props = {
  formData: PropertyFormData;
  amenities: AmenityWithTranslation[];
  locale: Locale;
  updateField: <K extends keyof PropertyFormData>(key: K, value: PropertyFormData[K]) => void;
  onNext: () => void;
  onBack: () => void;
};

// locale prop accepted for API consistency but not used directly here.
// Amenities were fetched server-side with the correct locale, so a.name is already localized.
export function AmenitiesStep({ formData, amenities, updateField, onNext, onBack }: Props) {
  const t = useTranslations("host.createProperty");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t("steps.amenities")}</h2>
        <p className="text-sm text-gray-500">{t("amenities.hint")}</p>
      </div>

      <AmenitiesPicker
        amenities={amenities}
        selected={formData.amenityIds}
        onChange={(ids) => updateField("amenityIds", ids)}
      />

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 rounded-md border border-gray-300 py-2 text-sm"
        >
          {t("navigation.back")}
        </button>
        <button
          type="button"
          onClick={onNext}
          className="flex-1 rounded-md bg-blue-600 py-2 text-sm font-medium text-white"
        >
          {t("navigation.next")}
        </button>
      </div>
    </div>
  );
}
