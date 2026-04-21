"use client";

import type { AmenityWithTranslation } from "@/modules/host/queries/get-amenities";

type Props = {
  amenities: AmenityWithTranslation[];
  selected: string[];
  onChange: (ids: string[]) => void;
};

export function AmenitiesPicker({ amenities, selected, onChange }: Props) {
  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {amenities.map((a) => {
        const isSelected = selected.includes(a.id);
        return (
          <button
            key={a.id}
            type="button"
            onClick={() => toggle(a.id)}
            className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors ${
              isSelected
                ? "border-blue-500 bg-blue-50 text-blue-700"
                : "border-gray-200 bg-white text-gray-700 hover:border-gray-300"
            }`}
          >
            <span>{a.icon}</span>
            <span className="truncate">{a.name}</span>
          </button>
        );
      })}
    </div>
  );
}
