"use client";

import { useTranslations } from "next-intl";
import type { BecomeHostInput } from "@/modules/host/validators/become-host";

type Props = {
  formData: BecomeHostInput;
  serverError: string | null;
  submitting: boolean;
  onBack: () => void;
  onSubmit: () => void;
};

export function StepReview({ formData, serverError, submitting, onBack, onSubmit }: Props) {
  const t = useTranslations("becomeHost");

  const rows = [
    { label: t("review.businessName"), value: formData.businessName },
    { label: t("review.taxId"), value: t("review.taxIdHidden") },
    {
      label: t("review.payoutProvider"),
      value: formData.payoutProvider === "opn" ? t("payout.opn") : t("payout.stripe"),
    },
  ];

  return (
    <div>
      <p className="text-gray-500 mb-6">{t("step3Description")}</p>

      <div className="border rounded-lg divide-y">
        {rows.map(({ label, value }) => (
          <div key={label} className="flex justify-between px-4 py-3 text-sm">
            <span className="text-gray-500">{label}</span>
            <span className="font-medium text-gray-900">{value}</span>
          </div>
        ))}
      </div>

      {serverError && <p className="text-red-500 text-sm mt-4">{serverError}</p>}

      <div className="flex gap-3 mt-6">
        <button
          onClick={onBack}
          disabled={submitting}
          className="flex-1 border border-gray-300 text-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
        >
          {t("buttons.back")}
        </button>
        <button
          onClick={onSubmit}
          disabled={submitting}
          className="flex-1 bg-blue-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {submitting ? "..." : t("buttons.submit")}
        </button>
      </div>
    </div>
  );
}
