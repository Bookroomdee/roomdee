"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { becomeHost } from "@/modules/host/actions/become-host";
import { StepBusinessInfo } from "./StepBusinessInfo";
import { StepPayoutProvider } from "./StepPayoutProvider";
import { StepReview } from "./StepReview";
import type { BecomeHostInput } from "@/modules/host/validators/become-host";

type FormData = Partial<BecomeHostInput>;

export function BecomeHostForm({ locale }: { locale: string }) {
  const t = useTranslations("becomeHost");
  const router = useRouter();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [formData, setFormData] = useState<FormData>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleStep1Done(data: Pick<BecomeHostInput, "businessName" | "taxId">) {
    setFormData((prev) => ({ ...prev, ...data }));
    setStep(2);
  }

  function handleStep2Done(data: Pick<BecomeHostInput, "payoutProvider">) {
    setFormData((prev) => ({ ...prev, ...data }));
    setStep(3);
  }

  async function handleSubmit() {
    setSubmitting(true);
    setServerError(null);

    const result = await becomeHost(formData);

    if (result.error) {
      setServerError(t(`errors.${result.error}`));
      setSubmitting(false);
      return;
    }

    toast.success(t("success"));
    setTimeout(() => {
      router.push(`/${locale}/dashboard`);
    }, 1200);
  }

  const steps = [
    { n: 1, title: t("step1Title") },
    { n: 2, title: t("step2Title") },
    { n: 3, title: t("step3Title") },
  ];

  return (
    <div className="max-w-lg mx-auto">
      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-8">
        {steps.map(({ n, title }, i) => (
          <div key={n} className="flex items-center gap-2">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                step >= n ? "bg-blue-600 text-white" : "bg-gray-200 text-gray-500"
              }`}
            >
              {n}
            </div>
            <span
              className={`text-sm ${step === n ? "font-medium text-gray-900" : "text-gray-400"}`}
            >
              {title}
            </span>
            {i < steps.length - 1 && (
              <div className={`h-px w-8 ${step > n ? "bg-blue-600" : "bg-gray-200"}`} />
            )}
          </div>
        ))}
      </div>

      {/* Steps */}
      {step === 1 && (
        <StepBusinessInfo
          defaultValues={{ businessName: formData.businessName, taxId: formData.taxId }}
          onNext={handleStep1Done}
        />
      )}
      {step === 2 && (
        <StepPayoutProvider
          defaultValue={formData.payoutProvider}
          onNext={handleStep2Done}
          onBack={() => setStep(1)}
        />
      )}
      {step === 3 &&
        (!formData.businessName || !formData.taxId || !formData.payoutProvider ? (
          <p className="text-red-500 text-sm">{t("errors.generic")}</p>
        ) : (
          <StepReview
            formData={{
              businessName: formData.businessName,
              taxId: formData.taxId,
              payoutProvider: formData.payoutProvider,
            }}
            serverError={serverError}
            submitting={submitting}
            onBack={() => setStep(2)}
            onSubmit={handleSubmit}
          />
        ))}
    </div>
  );
}
