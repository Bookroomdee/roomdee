"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { sendPasswordReset } from "@/modules/settings/actions/send-password-reset";
import type { PasswordResetState } from "@/modules/settings/types";

type Props = {
  email: string;
};

export function AccountSection({ email }: Props) {
  const t = useTranslations("settings.account");

  const [state, action, pending] = useActionState<PasswordResetState, FormData>(
    async (_prev: PasswordResetState) => {
      return sendPasswordReset(_prev);
    },
    { success: false }
  );

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("title")}</h2>
      <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

      <div className="mt-5 space-y-4">
        {/* Email (read-only) */}
        <div>
          <label className="block text-sm font-medium text-gray-700">{t("email")}</label>
          <div className="mt-1.5 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm text-gray-500">
            {email}
          </div>
          <p className="mt-1 text-xs text-gray-500">{t("emailManaged")}</p>
        </div>

        {/* Password reset */}
        <div className="flex items-center justify-between rounded-lg bg-gray-50 p-4">
          <div>
            <p className="text-sm font-medium text-gray-700">{t("password")}</p>
            <p className="text-xs text-gray-500">{t("passwordDescription")}</p>
          </div>
          <form action={action}>
            <button
              type="submit"
              disabled={pending || state.success}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {pending ? "..." : state.success ? t("resetSent") : t("sendResetEmail")}
            </button>
          </form>
        </div>
        {state.error && <p className="text-xs text-red-600">{state.error}</p>}
      </div>
    </div>
  );
}
