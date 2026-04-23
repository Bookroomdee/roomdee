import { Building2, CheckCircle, Clock } from "lucide-react";
import type { HostStats } from "../types";

type DashboardStatsProps = {
  stats: HostStats;
  locale: string;
  labels: {
    totalProperties: string;
    activeProperties: string;
    pendingBookings: string;
  };
};

type StatCardProps = {
  label: string;
  value: number;
  locale: string;
  icon: React.ReactNode;
};

function StatCard({ label, value, locale, icon }: StatCardProps) {
  const formatted = new Intl.NumberFormat(locale).format(value);
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 flex items-center gap-4 shadow-sm">
      <div className="p-3 bg-gray-100 rounded-lg text-gray-600">{icon}</div>
      <div>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="text-2xl font-bold text-gray-900">{formatted}</p>
      </div>
    </div>
  );
}

export function DashboardStats({ stats, locale, labels }: DashboardStatsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <StatCard
        label={labels.totalProperties}
        value={stats.totalProperties}
        locale={locale}
        icon={<Building2 size={22} />}
      />
      <StatCard
        label={labels.activeProperties}
        value={stats.activeProperties}
        locale={locale}
        icon={<CheckCircle size={22} />}
      />
      <StatCard
        label={labels.pendingBookings}
        value={stats.pendingBookings}
        locale={locale}
        icon={<Clock size={22} />}
      />
    </div>
  );
}
