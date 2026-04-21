"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import type { PropertyFormData } from "../PropertyForm";
import type { AmenityWithTranslation } from "@/modules/host/queries/get-amenities";
import type { Locale } from "@/shared/types";

type Props = {
  formData: PropertyFormData;
  propertyId: string;
  amenities: AmenityWithTranslation[];
  locale: Locale;
  clearDraft: () => void;
  onBack: () => void;
};

export function ReviewStep({
  formData,
  propertyId: _propertyId,
  amenities,
  locale,
  clearDraft,
  onBack,
}: Props) {
  const t = useTranslations("host.createProperty");
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const selectedAmenities = amenities.filter((a) => formData.amenityIds.includes(a.id));

  // Property status stays 'draft' — admin approval flow comes in SP4.
  // Audit log was already written by createPropertyDraft, so just clear local state and redirect.
  async function handleSubmit() {
    if (isSubmitting) return; // double-submit guard — disabled attr guards UI only
    setIsSubmitting(true);
    try {
      clearDraft(); // may throw if localStorage is unavailable
    } catch {
      setIsSubmitting(false);
      return;
    }
    router.push(`/${locale}/host/properties`); // App Router push does not throw
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("review.title")}</h2>

      {/* Basic Info — use existing i18n keys (type/bookingMode/paymentPolicy/cancellationPolicy)
          and enum value keys (types.hotel / bookingModes.instant / etc.) */}
      <section className="rounded-md border p-4 space-y-1">
        <h3 className="font-medium text-gray-700">{t("review.basicInfo")}</h3>
        <p className="text-sm text-gray-600">
          {t("basicInfo.type")}: {t(`basicInfo.types.${formData.type}`)} |{" "}
          {t("basicInfo.bookingMode")}: {t(`basicInfo.bookingModes.${formData.bookingMode}`)}
        </p>
        <p className="text-sm text-gray-600">
          {t("basicInfo.paymentPolicy")}: {t(`basicInfo.paymentPolicies.${formData.paymentPolicy}`)}{" "}
          | {t("basicInfo.cancellationPolicy")}:{" "}
          {t(`basicInfo.cancellationPolicies.${formData.cancellationPolicy}`)}
        </p>
        <p className="text-sm text-gray-600">
          {t("basicInfo.petFriendly")}: {formData.petFriendly ? t("common.yes") : t("common.no")}
        </p>
      </section>

      {/* Content */}
      <section className="rounded-md border p-4 space-y-1">
        <h3 className="font-medium text-gray-700">{t("review.content")}</h3>
        <p className="text-sm font-medium">
          {formData.translations.en.name} / {formData.translations.th.name}
        </p>
        <p className="text-sm text-gray-600">
          {formData.translations.en.address}, {formData.translations.en.city}
        </p>
      </section>

      {/* Location */}
      <section className="rounded-md border p-4 space-y-1">
        <h3 className="font-medium text-gray-700">{t("review.location")}</h3>
        <p className="text-sm text-gray-600">
          {formData.latitude !== null ? `${formData.latitude}, ${formData.longitude}` : "—"}
        </p>
      </section>

      {/* Amenities */}
      <section className="rounded-md border p-4 space-y-1">
        <h3 className="font-medium text-gray-700">{t("review.amenities")}</h3>
        {selectedAmenities.length === 0 ? (
          <p className="text-sm text-gray-400">{t("review.noAmenities")}</p>
        ) : (
          <p className="text-sm text-gray-600">{selectedAmenities.map((a) => a.name).join(", ")}</p>
        )}
      </section>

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
          onClick={handleSubmit}
          disabled={isSubmitting}
          className="flex-1 rounded-md bg-green-600 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {isSubmitting ? t("review.submitting") : t("review.submitButton")}
        </button>
      </div>
    </div>
  );
}
