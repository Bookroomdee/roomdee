"use client";

import { useState, useTransition, useCallback } from "react";
import { useTranslations } from "next-intl";
import { fetchAvailabilityAction } from "@/modules/host/actions/fetch-availability";
import { updateAvailability } from "@/modules/host/actions/update-availability";
import type { AvailabilityRow } from "@/modules/host/queries/get-availability";

// ─── Date helpers ─────────────────────────────────────────────────────────────
// ⚠️ CRITICAL: Always use "T00:00:00" suffix (local midnight), NOT bare "YYYY-MM-DD"
// Bare strings parse as UTC midnight → shifts date back by 7h in Thai timezone (UTC+7)

function toLocalDate(dateStr: string): Date {
  return new Date(dateStr + "T00:00:00");
}

function getDatesInMonth(year: number, month: number): string[] {
  const dates: string[] = [];
  const d = new Date(year, month, 1);
  while (d.getMonth() === month) {
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    dates.push(`${d.getFullYear()}-${m}-${day}`);
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

function getMonthStart(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

function getMonthEnd(year: number, month: number): string {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

function getSelectedDates(start: string, end: string): string[] {
  const [s, e] = start <= end ? [start, end] : [end, start];
  const dates: string[] = [];
  const d = toLocalDate(s);
  const endDate = toLocalDate(e);
  while (d <= endDate) {
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    dates.push(`${d.getFullYear()}-${m}-${day}`);
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

function formatDisplayDate(dateStr: string): string {
  return toLocalDate(dateStr).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

// ─── Types ────────────────────────────────────────────────────────────────────

type Props = {
  roomTypeId: string;
  initialData: AvailabilityRow[];
};

type DayStatus = "available" | "blocked" | "booked" | "channex-blocked";

// ─── Component ────────────────────────────────────────────────────────────────

export function AvailabilityCalendarInner({ roomTypeId, initialData }: Props) {
  const t = useTranslations("availability");

  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth()); // 0-indexed

  const [availMap, setAvailMap] = useState<Map<string, AvailabilityRow>>(
    () => new Map(initialData.map((r) => [r.date, r]))
  );

  const [selectedStart, setSelectedStart] = useState<string | null>(null);
  const [selectedEnd, setSelectedEnd] = useState<string | null>(null);
  const [isFetching, startFetchTransition] = useTransition();
  const [isUpdating, startUpdateTransition] = useTransition();
  const [toastMsg, setToastMsg] = useState<{ text: string; ok: boolean } | null>(null);

  // ─── Helpers ─────────────────────────────────────────────────────────────

  const getDayStatus = useCallback(
    (dateStr: string): DayStatus => {
      const row = availMap.get(dateStr);
      if (!row) return "available";
      if (row.availableCount === 0) return "booked";
      if (row.source === "channex" && row.status === "blocked") return "channex-blocked";
      return row.status;
    },
    [availMap]
  );

  const selectedDates =
    selectedStart && selectedEnd
      ? new Set(getSelectedDates(selectedStart, selectedEnd))
      : selectedStart
        ? new Set([selectedStart])
        : new Set<string>();

  // ─── Month navigation ─────────────────────────────────────────────────────

  function navigateMonth(delta: number) {
    const d = new Date(year, month + delta, 1);
    const newYear = d.getFullYear();
    const newMonth = d.getMonth();
    setYear(newYear);
    setMonth(newMonth);
    setSelectedStart(null);
    setSelectedEnd(null);

    startFetchTransition(async () => {
      try {
        const rows = await fetchAvailabilityAction({
          roomTypeId,
          startDate: getMonthStart(newYear, newMonth),
          endDate: getMonthEnd(newYear, newMonth),
        });
        setAvailMap(new Map(rows.map((r) => [r.date, r])));
      } catch {
        // Keep existing map on fetch error
      }
    });
  }

  // ─── Date click ──────────────────────────────────────────────────────────

  function handleDayClick(dateStr: string) {
    const status = getDayStatus(dateStr);
    // Fully-booked and channex rows are read-only
    if (status === "booked" || status === "channex-blocked") return;

    if (!selectedStart) {
      setSelectedStart(dateStr);
      setSelectedEnd(null);
      return;
    }
    if (!selectedEnd) {
      setSelectedEnd(dateStr);
      return;
    }
    // Third click: reset and start new selection
    setSelectedStart(dateStr);
    setSelectedEnd(null);
  }

  // ─── Batch action ─────────────────────────────────────────────────────────

  function handleBatch(status: "available" | "blocked") {
    if (!selectedStart) return;
    const end = selectedEnd ?? selectedStart;
    const dates = getSelectedDates(selectedStart, end);

    startUpdateTransition(async () => {
      try {
        await updateAvailability({ roomTypeId, dates, status });
        // Refetch to reflect DB truth
        const rows = await fetchAvailabilityAction({
          roomTypeId,
          startDate: getMonthStart(year, month),
          endDate: getMonthEnd(year, month),
        });
        setAvailMap(new Map(rows.map((r) => [r.date, r])));
        setSelectedStart(null);
        setSelectedEnd(null);
        setToastMsg({ text: t("toast.success"), ok: true });
      } catch {
        setToastMsg({ text: t("toast.error"), ok: false });
      } finally {
        setTimeout(() => setToastMsg(null), 3000);
      }
    });
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  const dates = getDatesInMonth(year, month);
  const firstDow = toLocalDate(dates[0]!).getDay(); // 0 = Sunday
  const monthLabel = toLocalDate(getMonthStart(year, month)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });

  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const selCount = selectedDates.size;
  const selStartDisplay = selectedStart ? formatDisplayDate(selectedStart) : "";
  const selEndDisplay = selectedEnd ? formatDisplayDate(selectedEnd) : "";
  const isPending = isFetching || isUpdating;

  function dayClass(dateStr: string, status: DayStatus): string {
    const inSel = selectedDates.has(dateStr);
    const base =
      "w-9 h-9 rounded-lg text-sm font-medium flex items-center justify-center select-none transition-colors";
    if (inSel) return `${base} bg-blue-100 text-blue-800 ring-2 ring-blue-400 cursor-pointer`;
    if (status === "booked") return `${base} bg-gray-100 text-gray-400 cursor-not-allowed`;
    if (status === "channex-blocked")
      return `${base} bg-orange-100 text-orange-700 cursor-not-allowed`;
    if (status === "blocked")
      return `${base} bg-red-100 text-red-700 line-through cursor-pointer hover:bg-red-200`;
    return `${base} bg-green-100 text-green-800 cursor-pointer hover:bg-green-200`;
  }

  return (
    <div className="max-w-md">
      {/* Toast notification */}
      {toastMsg && (
        <div
          className={`mb-4 px-4 py-2 rounded-lg text-sm font-medium ${
            toastMsg.ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
          }`}
        >
          {toastMsg.text}
        </div>
      )}

      <div
        className={`bg-white border border-gray-200 rounded-xl shadow-sm ${
          isPending ? "opacity-60 pointer-events-none" : ""
        }`}
      >
        {/* Month navigation header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <button
            onClick={() => navigateMonth(-1)}
            aria-label={t("nav.prev")}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600 text-lg"
          >
            ‹
          </button>
          <span className="font-semibold text-gray-900">{monthLabel}</span>
          <button
            onClick={() => navigateMonth(1)}
            aria-label={t("nav.next")}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600 text-lg"
          >
            ›
          </button>
        </div>

        {/* Calendar grid */}
        <div className="grid grid-cols-7 gap-1 px-3 pt-2 pb-1">
          {/* Day-of-week headers */}
          {DAY_NAMES.map((d) => (
            <div key={d} className="text-center text-xs font-semibold text-gray-400 py-1">
              {d}
            </div>
          ))}

          {/* Empty leading cells */}
          {Array.from({ length: firstDow }).map((_, i) => (
            <div key={`empty-${i}`} />
          ))}

          {/* Date cells */}
          {dates.map((dateStr) => {
            const status = getDayStatus(dateStr);
            return (
              <div
                key={dateStr}
                className={dayClass(dateStr, status)}
                onClick={() => handleDayClick(dateStr)}
                title={dateStr}
              >
                {parseInt(dateStr.slice(8), 10)}
              </div>
            );
          })}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 px-3 py-3 border-t border-gray-100">
          {[
            { dot: "bg-green-400", label: t("legend.available") },
            { dot: "bg-red-400", label: t("legend.blocked") },
            { dot: "bg-gray-300", label: t("legend.fullyBooked") },
          ].map(({ dot, label }) => (
            <span key={label} className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className={`w-2.5 h-2.5 rounded-full ${dot}`} />
              {label}
            </span>
          ))}
        </div>

        {/* Batch action panel */}
        {selectedStart && (
          <div className="border-t border-gray-100 px-3 py-3 bg-blue-50 rounded-b-xl">
            <p className="text-sm text-blue-800 font-medium mb-2">
              {selCount === 1
                ? selStartDisplay
                : `${selStartDisplay} – ${selEndDisplay} (${selCount})`}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => handleBatch("blocked")}
                className="px-3 py-1.5 bg-red-100 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-200 transition-colors"
              >
                {t("batch.blockAll")}
              </button>
              <button
                onClick={() => handleBatch("available")}
                className="px-3 py-1.5 bg-green-100 text-green-800 text-xs font-semibold rounded-lg hover:bg-green-200 transition-colors"
              >
                {t("batch.unblockAll")}
              </button>
              <button
                onClick={() => {
                  setSelectedStart(null);
                  setSelectedEnd(null);
                }}
                className="ml-auto px-3 py-1.5 text-gray-500 text-xs hover:text-gray-700 transition-colors"
              >
                {t("batch.clear")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
