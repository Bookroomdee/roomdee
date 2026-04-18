"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback } from "react";
import { useTranslations } from "next-intl";
import type { PropertyFormData } from "../PropertyForm";

// BLOCKER: Leaflet accesses window at import — must be dynamic with ssr:false
const LocationPicker = dynamic(() => import("../LocationPicker").then((m) => m.LocationPicker), {
  ssr: false,
});

type Props = {
  formData: PropertyFormData;
  updateField: <K extends keyof PropertyFormData>(key: K, value: PropertyFormData[K]) => void;
  onNext: () => void;
  onBack: () => void;
};

export function LocationStep({ formData, updateField, onNext, onBack }: Props) {
  const t = useTranslations("host.createProperty");
  const isValid = formData.latitude !== null && formData.longitude !== null;

  // Memoize onChange so LocationPicker's useEffect dep array gets a stable reference.
  // Without this, every render creates a new arrow function → Leaflet map teardown/recreate on each keystroke.
  const handleLocationChange = useCallback(
    (lat: number, lng: number) => {
      updateField("latitude", lat);
      updateField("longitude", lng);
    },
    [updateField]
  );

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("steps.location")}</h2>
      <p className="text-sm text-gray-500">{t("location.hint")}</p>

      <Suspense
        fallback={<div className="h-[350px] w-full animate-pulse rounded-md bg-gray-200" />}
      >
        <LocationPicker
          latitude={formData.latitude}
          longitude={formData.longitude}
          onChange={handleLocationChange}
        />
      </Suspense>

      {/* Manual coordinate input fallback */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700">
            {t("location.latitude")}
          </label>
          <input
            type="number"
            step="0.000001"
            value={formData.latitude ?? ""}
            onChange={(e) => {
              // NaN guard: parseFloat('') === NaN — convert to null so validation rejects it correctly
              const val = parseFloat(e.target.value);
              updateField("latitude", isNaN(val) ? null : val);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">
            {t("location.longitude")}
          </label>
          <input
            type="number"
            step="0.000001"
            value={formData.longitude ?? ""}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              updateField("longitude", isNaN(val) ? null : val);
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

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
          disabled={!isValid}
          className="flex-1 rounded-md bg-blue-600 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {t("navigation.next")}
        </button>
      </div>
    </div>
  );
}
