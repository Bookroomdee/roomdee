"use client";

import { useActionState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { upsertBasePricing } from "@/modules/host/actions/upsert-base-pricing";
import type { UpsertBasePricingResult } from "@/modules/host/types";
import type { BasePricingData } from "@/modules/host/types";

type Props = {
  roomTypeId: string;
  initialData: BasePricingData | null;
};

export function BasePricingForm({ roomTypeId, initialData }: Props) {
  const t = useTranslations("pricing");

  // .bind(null, roomTypeId) — ผูก roomTypeId เป็น arg แรกของ server action
  // ทำให้ roomTypeId ไม่อยู่ใน FormData → ป้องกัน client แก้ไขค่า (QA-27)
  const boundAction = upsertBasePricing.bind(null, roomTypeId);

  const [state, action, pending] = useActionState<UpsertBasePricingResult | null, FormData>(
    boundAction,
    null
  );

  // แสดง toast เมื่อบันทึกสำเร็จ
  useEffect(() => {
    if (state?.success) {
      toast.success(t("success"));
    }
  }, [state, t]);

  // ค่าเริ่มต้น — ถ้ามีข้อมูลเดิมจาก DB ให้ใช้ parseFloat() แปลง string → number
  // Drizzle คืน numeric columns เป็น string เสมอ (เช่น "1500.00")
  const defaults = {
    nightlyRate: initialData ? parseFloat(initialData.nightlyRate) : undefined,
    weeklyDiscount: initialData ? parseFloat(initialData.weeklyDiscount) : 0,
    monthlyDiscount: initialData ? parseFloat(initialData.monthlyDiscount) : 0,
    depositPercentage: initialData ? parseFloat(initialData.depositPercentage) : 0,
    currency: initialData?.currency ?? "THB",
  };

  // Helper: ดึง field error จาก state (ถ้ามี)
  const fieldError = (field: string): string | undefined => {
    if (!state || state.success) return undefined;
    if (state.error === "validationError" && state.fieldErrors?.[field]) {
      return t(`validation.${state.fieldErrors[field]}`);
    }
    return undefined;
  };

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-bold text-gray-900">{t("pageTitle")}</h1>
      <p className="mt-1 text-sm text-gray-500">{t("discountNote")}</p>

      <form action={action} className="mt-6 space-y-5">
        {/* ราคาต่อคืน */}
        <div>
          <label htmlFor="nightlyRate" className="block text-sm font-medium text-gray-700">
            {t("nightlyRate")}
          </label>
          <input
            type="number"
            id="nightlyRate"
            name="nightlyRate"
            step="0.01"
            min="1"
            defaultValue={defaults.nightlyRate}
            placeholder={t("nightlyRatePlaceholder")}
            className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            required
          />
          {fieldError("nightlyRate") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("nightlyRate")}</p>
          )}
        </div>

        {/* สกุลเงิน */}
        <div>
          <label htmlFor="currency" className="block text-sm font-medium text-gray-700">
            {t("currency")}
          </label>
          <select
            id="currency"
            name="currency"
            defaultValue={defaults.currency}
            className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          >
            <option value="THB">{t("currencyTHB")}</option>
            <option value="USD">{t("currencyUSD")}</option>
          </select>
          {fieldError("currency") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("currency")}</p>
          )}
        </div>

        {/* ส่วนลดรายสัปดาห์ */}
        <div>
          <label htmlFor="weeklyDiscount" className="block text-sm font-medium text-gray-700">
            {t("weeklyDiscount")}
          </label>
          <div className="relative mt-1.5">
            <input
              type="number"
              id="weeklyDiscount"
              name="weeklyDiscount"
              step="0.01"
              min="0"
              max="99.99"
              defaultValue={defaults.weeklyDiscount}
              placeholder={t("weeklyDiscountPlaceholder")}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2.5 pr-8 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">
              %
            </span>
          </div>
          {fieldError("weeklyDiscount") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("weeklyDiscount")}</p>
          )}
        </div>

        {/* ส่วนลดรายเดือน */}
        <div>
          <label htmlFor="monthlyDiscount" className="block text-sm font-medium text-gray-700">
            {t("monthlyDiscount")}
          </label>
          <div className="relative mt-1.5">
            <input
              type="number"
              id="monthlyDiscount"
              name="monthlyDiscount"
              step="0.01"
              min="0"
              max="99.99"
              defaultValue={defaults.monthlyDiscount}
              placeholder={t("monthlyDiscountPlaceholder")}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2.5 pr-8 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">
              %
            </span>
          </div>
          {fieldError("monthlyDiscount") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("monthlyDiscount")}</p>
          )}
        </div>

        {/* เงินมัดจำ */}
        <div>
          <label htmlFor="depositPercentage" className="block text-sm font-medium text-gray-700">
            {t("depositPercentage")}
          </label>
          <div className="relative mt-1.5">
            <input
              type="number"
              id="depositPercentage"
              name="depositPercentage"
              step="0.01"
              min="0"
              max="100"
              defaultValue={defaults.depositPercentage}
              placeholder={t("depositPercentagePlaceholder")}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2.5 pr-8 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">
              %
            </span>
          </div>
          {fieldError("depositPercentage") && (
            <p className="mt-1 text-sm text-red-600">{fieldError("depositPercentage")}</p>
          )}
        </div>

        {/* Server error (ไม่ใช่ field-level) */}
        {state && !state.success && state.error !== "validationError" && (
          <p className="text-sm text-red-600">{t(`errors.${state.error}`)}</p>
        )}

        {/* ปุ่มบันทึก */}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {pending ? t("saving") : t("save")}
        </button>
      </form>
    </div>
  );
}
