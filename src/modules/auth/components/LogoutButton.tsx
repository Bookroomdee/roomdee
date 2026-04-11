"use client";

import { useLocale, useTranslations } from "next-intl";
import { logout } from "../actions/logout";

export default function LogoutButton() {
  const t = useTranslations("common");
  const locale = useLocale();
  return (
    <form action={logout}>
      {/* Pass locale so the server action can redirect to /{locale}/login */}
      <input type="hidden" name="locale" value={locale} />
      <button
        type="submit"
        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        {t("logout")}
      </button>
    </form>
  );
}
