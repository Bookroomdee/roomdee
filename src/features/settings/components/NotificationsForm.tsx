"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import {
  updateNotifications,
  type NotificationsState,
} from "@/features/settings/actions/updateNotifications";

type NotificationPrefs = {
  bookingConfirmations: boolean;
  messages: boolean;
  promotions: boolean;
};

type Props = {
  preferences: NotificationPrefs;
};

function Toggle({
  name,
  defaultChecked,
  label,
  description,
}: {
  name: string;
  defaultChecked: boolean;
  label: string;
  description: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between">
      <div>
        <p className="text-sm font-medium text-gray-700">{label}</p>
        <p className="text-xs text-gray-500">{description}</p>
      </div>
      <input type="hidden" name={name} value="false" />
      <input
        type="checkbox"
        name={name}
        value="true"
        defaultChecked={defaultChecked}
        className="peer sr-only"
      />
      <div className="relative h-6 w-11 shrink-0 rounded-full bg-gray-300 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-blue-600 peer-checked:after:translate-x-5" />
    </label>
  );
}

export function NotificationsForm({ preferences }: Props) {
  const t = useTranslations("settings.notifications");

  const [state, action, pending] = useActionState<NotificationsState, FormData>(
    updateNotifications,
    { success: false }
  );

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">{t("title")}</h2>
      <p className="mt-1 text-sm text-gray-500">{t("subtitle")}</p>

      <form action={action} className="mt-5 space-y-4">
        <Toggle
          name="bookingConfirmations"
          defaultChecked={preferences.bookingConfirmations}
          label={t("bookingConfirmations")}
          description={t("bookingConfirmationsDescription")}
        />
        <div className="border-t border-gray-100" />
        <Toggle
          name="messages"
          defaultChecked={preferences.messages}
          label={t("messages")}
          description={t("messagesDescription")}
        />
        <div className="border-t border-gray-100" />
        <Toggle
          name="promotions"
          defaultChecked={preferences.promotions}
          label={t("promotions")}
          description={t("promotionsDescription")}
        />

        <div className="flex items-center justify-end gap-3 pt-2">
          {state.success && <p className="text-sm text-green-600">{t("saved")}</p>}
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
