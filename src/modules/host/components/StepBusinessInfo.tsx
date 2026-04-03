"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { BecomeHostInput } from "@/modules/host/validators/become-host";

type Props = {
  defaultValues?: { businessName?: string; taxId?: string };
  onNext: (data: Pick<BecomeHostInput, "businessName" | "taxId">) => void;
};

export function StepBusinessInfo({ defaultValues, onNext }: Props) {
  const t = useTranslations("becomeHost");

  const [businessName, setBusinessName] = useState(defaultValues?.businessName ?? "");
  const [taxId, setTaxId] = useState(defaultValues?.taxId ?? "");
  const [errors, setErrors] = useState<{ businessName?: string; taxId?: string }>({});

  function validate() {
    const next: typeof errors = {};
    if (!businessName.trim()) next.businessName = t("validation.businessNameRequired");
    if (!/^\d{13}$/.test(taxId)) next.taxId = t("validation.taxIdFormat");
    return next;
  }

  function handleNext() {
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    onNext({ businessName: businessName.trim(), taxId });
  }

  return (
    <div>
      <p className="text-gray-500 mb-6">{t("step1Description")}</p>

      <div className="flex flex-col gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t("fields.businessName")}
          </label>
          <input
            type="text"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder={t("fields.businessNamePlaceholder")}
            className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {errors.businessName && (
            <p className="text-red-500 text-xs mt-1">{errors.businessName}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t("fields.taxId")}
          </label>
          <input
            type="text"
            value={taxId}
            onChange={(e) => setTaxId(e.target.value.replace(/\D/g, "").slice(0, 13))}
            placeholder={t("fields.taxIdPlaceholder")}
            maxLength={13}
            className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {errors.taxId && <p className="text-red-500 text-xs mt-1">{errors.taxId}</p>}
        </div>
      </div>

      <button
        onClick={handleNext}
        className="mt-6 w-full bg-blue-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
      >
        {t("buttons.next")}
      </button>
    </div>
  );
}
