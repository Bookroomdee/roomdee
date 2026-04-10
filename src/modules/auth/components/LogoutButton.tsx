"use client";

import { useTranslations } from "next-intl";
import { logout } from "../actions/logout";

export default function LogoutButton() {
  const t = useTranslations("common");
  return (
    <form action={logout}>
      <button
        type="submit"
        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        {t("logout")}
      </button>
    </form>
  );
}
