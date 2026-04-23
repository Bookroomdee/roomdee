"use client";

import dynamic from "next/dynamic";
import type { AvailabilityRow } from "@/modules/host/queries/get-availability";

type Props = {
  roomTypeId: string;
  initialData: AvailabilityRow[];
};

// dynamic({ ssr: false }) prevents server-side window access crash.
// The inner component calls new Date() and accesses browser Date APIs.
const AvailabilityCalendarInner = dynamic(
  () =>
    import("./AvailabilityCalendarInner").then((mod) => ({
      default: mod.AvailabilityCalendarInner,
    })),
  { ssr: false, loading: () => <CalendarSkeleton /> }
);

function CalendarSkeleton() {
  return (
    <div className="max-w-md animate-pulse">
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
        <div className="h-6 bg-gray-200 rounded w-40 mx-auto mb-4" />
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} className="w-9 h-9 bg-gray-100 rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function AvailabilityCalendar(props: Props) {
  return <AvailabilityCalendarInner {...props} />;
}
