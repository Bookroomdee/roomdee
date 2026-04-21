"use client";

import { useState } from "react";

export type BilingualInputProps = {
  label: string;
  fieldName: string;
  valueTh: string;
  valueEn: string;
  onChange: (lang: "th" | "en", value: string) => void;
  multiline?: boolean;
  required?: boolean;
};

export function BilingualInput({
  label,
  fieldName,
  valueTh,
  valueEn,
  onChange,
  multiline = false,
  required = false,
}: BilingualInputProps) {
  const [activeTab, setActiveTab] = useState<"th" | "en">("th");
  const value = activeTab === "th" ? valueTh : valueEn;

  const sharedProps = {
    id: `${fieldName}-${activeTab}`,
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(activeTab, e.target.value),
    required,
    className:
      "w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500",
  };

  return (
    <div className="space-y-1">
      <label
        htmlFor={`${fieldName}-${activeTab}`}
        className="block text-sm font-medium text-gray-700"
      >
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>

      <div className="flex gap-1 rounded-md bg-gray-100 p-1 w-fit">
        {(["th", "en"] as const).map((lang) => (
          <button
            key={lang}
            type="button"
            onClick={() => setActiveTab(lang)}
            className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
              activeTab === lang
                ? "bg-white text-gray-900 shadow-sm"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            {lang === "th" ? "TH" : "EN"}
          </button>
        ))}
      </div>

      {multiline ? <textarea {...sharedProps} rows={4} /> : <input {...sharedProps} type="text" />}

      <div className="flex gap-2 text-xs text-gray-400">
        <span className={valueTh ? "text-green-600" : ""}>TH {valueTh ? "✓" : "○"}</span>
        <span className={valueEn ? "text-green-600" : ""}>EN {valueEn ? "✓" : "○"}</span>
      </div>
    </div>
  );
}
