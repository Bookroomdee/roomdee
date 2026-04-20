import Image from "next/image";
import { Link } from "@/shared/lib/i18n/routing";
import { getTranslations } from "next-intl/server";
import type { PropertyStatus } from "@/shared/types";
import type { PropertyListItem } from "../queries/get-host-properties";

type PropertyCardProps = {
  item: PropertyListItem;
};

// Tailwind classes for each status badge — defined as a Record to ensure all 5 statuses are covered.
const STATUS_STYLES: Record<PropertyStatus, string> = {
  draft: "bg-gray-100 text-gray-600",
  pending_review: "bg-amber-100 text-amber-700",
  active: "bg-green-100 text-green-700",
  suspended: "bg-red-100 text-red-700",
  archived: "bg-gray-200 text-gray-500",
};

export async function PropertyCard({ item }: PropertyCardProps) {
  const t = await getTranslations("propertyList");
  // Fallback when translation row is missing for the current locale
  const displayName = item.name ?? t("untitledProperty");

  return (
    <Link
      href={`/properties/${item.id}/edit`}
      className="flex gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
      aria-label={displayName}
    >
      {/* Cover photo — 96×96 px matching Booking.com/Agoda card thumbnail style */}
      <div className="relative w-24 h-24 flex-shrink-0 rounded overflow-hidden">
        {item.thumbnailUrl ? (
          <Image
            src={item.thumbnailUrl}
            alt={displayName}
            fill
            className="object-cover"
            sizes="96px"
          />
        ) : (
          // Explicit placeholder div — never render <Image> with a null src
          <div
            className="w-full h-full bg-gray-200 flex items-center justify-center"
            aria-hidden="true"
          >
            <span className="text-gray-400 text-xs text-center px-1">{t("noPhoto")}</span>
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <h3 className="font-semibold text-gray-900 truncate">{displayName}</h3>
        <p className="text-sm text-gray-500 mt-0.5">{t(`type.${item.type}`)}</p>
        <span
          className={`inline-block mt-2 px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLES[item.status]}`}
        >
          {t(`status.${item.status}`)}
        </span>
      </div>

      <span className="text-sm text-blue-600 flex-shrink-0 self-center" aria-hidden="true">
        {t("edit")} →
      </span>
    </Link>
  );
}
