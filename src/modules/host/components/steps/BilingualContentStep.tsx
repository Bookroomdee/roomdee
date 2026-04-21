"use client";

import { useTranslations } from "next-intl";
import { BilingualInput } from "@/shared/components/BilingualInput";
import type { PropertyFormData, BilingualFields } from "../PropertyForm";

type Props = {
  formData: PropertyFormData;
  updateTranslation: (lang: "th" | "en", field: keyof BilingualFields, value: string) => void;
  onNext: () => void;
  onBack: () => void;
};

export function BilingualContentStep({ formData, updateTranslation, onNext, onBack }: Props) {
  const t = useTranslations("host.createProperty");

  const isValid = (["th", "en"] as const).every((lang) =>
    (["name", "description", "address", "city", "province"] as const).every(
      (f) => formData.translations[lang][f].trim() !== ""
    )
  );

  const FIELDS: { field: keyof BilingualFields; multiline?: boolean }[] = [
    { field: "name" },
    { field: "description", multiline: true },
    { field: "address" },
    { field: "city" },
    { field: "province" },
  ];

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t("steps.content")}</h2>

      {FIELDS.map(({ field, multiline }) => (
        <BilingualInput
          key={field}
          label={t(`content.${field}`)}
          fieldName={field}
          valueTh={formData.translations.th[field]}
          valueEn={formData.translations.en[field]}
          onChange={(lang, value) => updateTranslation(lang, field, value)}
          multiline={multiline}
          required
        />
      ))}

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
