import { Building2, CheckCircle, Clock } from "lucide-react";
import type { HostStats } from "../types";

type DashboardStatsProps = {
  stats: HostStats;
  labels: {
    totalProperties: string;
    activeProperties: string;
    pendingBookings: string;
  };
};

type StatCardProps = {
  label: string;
  value: number;
  icon: React.ReactNode;
};

function StatCard({ label, value, icon }: StatCardProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 flex items-center gap-4 shadow-sm">
      <div className="p-3 bg-gray-100 rounded-lg text-gray-600">{icon}</div>
      <div>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
      </div>
    </div>
  );
}

export function DashboardStats({ stats, labels }: DashboardStatsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <StatCard
        label={labels.totalProperties}
        value={stats.totalProperties}
        icon={<Building2 size={22} />}
      />
      <StatCard
        label={labels.activeProperties}
        value={stats.activeProperties}
        icon={<CheckCircle size={22} />}
      />
      <StatCard
        label={labels.pendingBookings}
        value={stats.pendingBookings}
        icon={<Clock size={22} />}
      />
    </div>
  );
}
