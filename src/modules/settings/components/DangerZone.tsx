"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/shared/lib/i18n/routing";
import { deleteAccount } from "@/modules/settings/actions/deleteAccount";
import type { DeleteAccountState } from "@/modules/settings/types";

type Props = {
  email: string;
};

export function DangerZone({ email }: Props) {
  const t = useTranslations("settings.dangerZone");
  const router = useRouter();
  const [showModal, setShowModal] = useState(false);

  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(
    async (_prev: DeleteAccountState, formData: FormData) => {
      const result = await deleteAccount(_prev, formData);
      if (result.success) {
        router.push("/");
      }
      return result;
    },
    { success: false }
  );

  return (
    <>
      <div className="rounded-xl border border-red-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-red-600">{t("title")}</h2>
        <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

        <div className="mt-5 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-700">{t("deleteAccount")}</p>
            <p className="text-xs text-gray-500">{t("deleteDescription")}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            {t("deleteButton")}
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">{t("deleteModalTitle")}</h3>
            <p className="mt-2 text-sm text-gray-500">{t("deleteModalDescription")}</p>

            <form action={action} className="mt-4">
              <label htmlFor="confirmEmail" className="block text-sm font-medium text-gray-700">
                {t("confirmEmail")}
              </label>
              <input
                id="confirmEmail"
                name="confirmEmail"
                type="email"
                placeholder={email}
                required
                className="mt-1.5 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-1 focus:ring-red-500"
              />
              {state.error && <p className="mt-1 text-xs text-red-600">{state.error}</p>}

              <div className="mt-4 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {pending ? "..." : t("confirmDelete")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
