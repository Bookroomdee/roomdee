"use client";

import { useTranslations } from "next-intl";
import {
  PROPERTY_TYPES,
  BOOKING_MODES,
  PAYMENT_POLICIES,
  CANCELLATION_POLICIES,
} from "@/shared/types";
import type { PropertyFormData } from "../PropertyForm";

type Props = {
  formData: PropertyFormData;
  updateField: <K extends keyof PropertyFormData>(key: K, value: PropertyFormData[K]) => void;
  onNext: () => void;
};

export function BasicInfoStep({ formData, updateField, onNext }: Props) {
  const t = useTranslations("host.createProperty");
  const isValid =
    formData.type !== "" &&
    formData.bookingMode !== "" &&
    formData.paymentPolicy !== "" &&
    formData.cancellationPolicy !== "";

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("steps.basicInfo")}</h2>

      {/* Property Type */}
      <div className="space-y-1">
        <label className="block text-sm font-medium text-gray-700">{t("basicInfo.type")} *</label>
        <select
          value={formData.type}
          onChange={(e) => updateField("type", e.target.value as PropertyFormData["type"])}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">—</option>
          {PROPERTY_TYPES.map((v) => (
            <option key={v} value={v}>
              {t(`basicInfo.types.${v}`)}
            </option>
          ))}
        </select>
      </div>

      {/* Booking Mode */}
      <div className="space-y-1">
        <label className="block text-sm font-medium text-gray-700">
          {t("basicInfo.bookingMode")} *
        </label>
        <div className="flex gap-4">
          {BOOKING_MODES.map((v) => (
            <label key={v} className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="bookingMode"
                value={v}
                checked={formData.bookingMode === v}
                onChange={() => updateField("bookingMode", v)}
              />
              <span className="text-sm">{t(`basicInfo.bookingModes.${v}`)}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Payment Policy */}
      <div className="space-y-1">
        <label className="block text-sm font-medium text-gray-700">
          {t("basicInfo.paymentPolicy")} *
        </label>
        <div className="flex flex-col gap-2">
          {PAYMENT_POLICIES.map((v) => (
            <label key={v} className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="paymentPolicy"
                value={v}
                checked={formData.paymentPolicy === v}
                onChange={() => updateField("paymentPolicy", v)}
              />
              <span className="text-sm">{t(`basicInfo.paymentPolicies.${v}`)}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Cancellation Policy */}
      <div className="space-y-1">
        <label className="block text-sm font-medium text-gray-700">
          {t("basicInfo.cancellationPolicy")} *
        </label>
        <select
          value={formData.cancellationPolicy}
          onChange={(e) =>
            updateField(
              "cancellationPolicy",
              e.target.value as PropertyFormData["cancellationPolicy"]
            )
          }
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">—</option>
          {CANCELLATION_POLICIES.map((v) => (
            <option key={v} value={v}>
              {t(`basicInfo.cancellationPolicies.${v}`)}
            </option>
          ))}
        </select>
      </div>

      {/* Pet Friendly toggle */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => updateField("petFriendly", !formData.petFriendly)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            formData.petFriendly ? "bg-blue-600" : "bg-gray-300"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              formData.petFriendly ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
        <span className="text-sm font-medium text-gray-700">{t("basicInfo.petFriendly")}</span>
      </div>

      <button
        type="button"
        disabled={!isValid}
        onClick={onNext}
        className="w-full rounded-md bg-blue-600 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {t("navigation.next")}
      </button>
    </div>
  );
}
