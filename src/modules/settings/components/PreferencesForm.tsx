"use client";

import { useActionState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/shared/lib/i18n/routing";
import { updatePreferences } from "@/modules/settings/actions/updatePreferences";
import type { PreferencesState } from "@/modules/settings/types";
import type { Locale, Currency } from "@/shared/types";

type Props = {
  preferredLocale: Locale;
  preferredCurrency: Currency;
};

export function PreferencesForm({ preferredLocale, preferredCurrency }: Props) {
  const t = useTranslations("settings.preferences");
  const router = useRouter();

  const [state, action, pending] = useActionState<PreferencesState, FormData>(updatePreferences, {
    success: false,
  });

  useEffect(() => {
    if (state.success && state.redirectTo) {
      router.push(state.redirectTo);
    }
  }, [state, router]);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("title")}</h2>
      <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

      <form action={action} className="mt-5">
        <div className="flex gap-4">
          <div className="flex-1">
            <label htmlFor="preferredLocale" className="block text-sm font-medium text-gray-700">
              {t("language")}
            </label>
            <select
              id="preferredLocale"
              name="preferredLocale"
              defaultValue={preferredLocale}
              className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            >
              <option value="en">English</option>
              <option value="th">ไทย</option>
            </select>
          </div>

          <div className="flex-1">
            <label htmlFor="preferredCurrency" className="block text-sm font-medium text-gray-700">
              {t("currency")}
            </label>
            <select
              id="preferredCurrency"
              name="preferredCurrency"
              defaultValue={preferredCurrency}
              className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            >
              <option value="THB">THB (฿)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-3">
          {state.success && !state.redirectTo && (
            <p className="text-sm text-green-600">{t("saved")}</p>
          )}
          {state.error && <p className="text-sm text-red-600">{t("error")}</p>}
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {pending ? "..." : t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}
