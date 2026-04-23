"use client";

import Link from "next/link";
import { useMemo } from "react";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Building2, CalendarDays, Banknote } from "lucide-react";

type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
};

type HostSidebarProps = {
  locale: string;
  labels: {
    title: string;
    dashboard: string;
    properties: string;
    calendar: string;
    payouts: string;
  };
};

export function HostSidebar({ locale, labels }: HostSidebarProps) {
  const pathname = usePathname();

  // Route group "(host)" is NOT a URL segment — paths are /{locale}/dashboard etc.
  const navItems = useMemo<NavItem[]>(
    () => [
      {
        href: `/${locale}/dashboard`,
        label: labels.dashboard,
        icon: <LayoutDashboard size={18} />,
      },
      {
        href: `/${locale}/properties`,
        label: labels.properties,
        icon: <Building2 size={18} />,
      },
      {
        href: `/${locale}/calendar`,
        label: labels.calendar,
        icon: <CalendarDays size={18} />,
      },
      {
        href: `/${locale}/payouts`,
        label: labels.payouts,
        icon: <Banknote size={18} />,
      },
    ],
    [locale, labels]
  );

  return (
    <aside
      aria-label={labels.title}
      className="w-64 min-h-screen bg-gray-900 text-white flex flex-col"
    >
      <div className="p-6 border-b border-gray-700">
        <h2 className="text-lg font-bold tracking-tight">{labels.title}</h2>
      </div>
      <nav aria-label={labels.title} className="flex-1 p-4 flex flex-col gap-1">
        {navItems.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-white/10 text-white"
                  : "text-gray-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              {item.icon}
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
