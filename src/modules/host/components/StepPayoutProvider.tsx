"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { BecomeHostInput } from "@/modules/host/validators/become-host";

type PayoutProvider = BecomeHostInput["payoutProvider"];

type Props = {
  defaultValue?: PayoutProvider;
  onNext: (data: Pick<BecomeHostInput, "payoutProvider">) => void;
  onBack: () => void;
};

export function StepPayoutProvider({ defaultValue, onNext, onBack }: Props) {
  const t = useTranslations("becomeHost");

  const [selected, setSelected] = useState<PayoutProvider | undefined>(defaultValue);
  const [error, setError] = useState<string | null>(null);

  function handleNext() {
    if (!selected) {
      setError(t("validation.payoutRequired"));
      return;
    }
    onNext({ payoutProvider: selected });
  }

  const options: { value: PayoutProvider; label: string; description: string }[] = [
    { value: "opn", label: t("payout.opn"), description: t("payout.opnDescription") },
    { value: "stripe", label: t("payout.stripe"), description: t("payout.stripeDescription") },
  ];

  return (
    <div>
      <p className="text-gray-500 mb-6">{t("step2Description")}</p>

      <div className="flex flex-col gap-3">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => {
              setSelected(opt.value);
              setError(null);
            }}
            className={`w-full text-left border rounded-lg p-4 transition-colors ${
              selected === opt.value
                ? "border-blue-600 bg-blue-50"
                : "border-gray-200 hover:border-gray-300"
            }`}
          >
            <p className="font-medium text-sm text-gray-900">{opt.label}</p>
            <p className="text-xs text-gray-500 mt-1">{opt.description}</p>
          </button>
        ))}
      </div>

      {error && <p className="text-red-500 text-xs mt-2">{error}</p>}

      <div className="flex gap-3 mt-6">
        <button
          onClick={onBack}
          className="flex-1 border border-gray-300 text-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50"
        >
          {t("buttons.back")}
        </button>
        <button
          onClick={handleNext}
          className="flex-1 bg-blue-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
        >
          {t("buttons.next")}
        </button>
      </div>
    </div>
  );
}
