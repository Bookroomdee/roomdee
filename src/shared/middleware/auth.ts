import type { Role } from "@/shared/types";
import { routing } from "@/shared/lib/i18n/routing";

const lp = routing.locales.join("|");

// Route group → required role mapping
const PROTECTED_ROUTES: Record<string, Role> = {
  "(host)": "host",
  "(admin)": "admin",
};

export function getRequiredRole(pathname: string): Role | null {
  for (const [group, role] of Object.entries(PROTECTED_ROUTES)) {
    if (
      group === "(host)" &&
      new RegExp(`/(${lp})/(dashboard|properties|bookings|payouts)`).test(pathname)
    ) {
      return role;
    }
    if (group === "(admin)" && new RegExp(`/(${lp})/admin`).test(pathname)) {
      return role;
    }
  }
  return null;
}

export function isAuthRoute(pathname: string): boolean {
  return new RegExp(`/(${lp})/(login|register|forgot-password|callback)`).test(pathname);
}

export function isAccountRoute(pathname: string): boolean {
  return new RegExp(`/(${lp})/(account|settings)`).test(pathname);
}
