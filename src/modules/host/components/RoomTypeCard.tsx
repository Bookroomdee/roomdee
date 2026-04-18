import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { RoomTypeListItem } from "@/modules/host";

type RoomTypeCardProps = {
  item: RoomTypeListItem;
  propertyId: string;
  locale: string;
};

export async function RoomTypeCard({ item, propertyId, locale }: RoomTypeCardProps) {
  const t = await getTranslations("roomTypes");

  const nightlyRateLabel = item.nightlyRate
    ? t("nightlyRate", {
        rate: parseFloat(item.nightlyRate).toLocaleString(locale, { numberingSystem: "latn" }),
      })
    : t("priceNotSet");

  return (
    <Link
      href={`/${locale}/properties/${propertyId}/room-types/${item.id}/edit`}
      className="flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
      aria-label={item.name}
    >
      {item.thumbnailUrl ? (
        <Image
          src={item.thumbnailUrl}
          alt={item.name}
          width={80}
          height={80}
          className="rounded object-cover flex-shrink-0"
        />
      ) : (
        <div className="w-20 h-20 bg-gray-200 rounded flex-shrink-0" aria-hidden="true" />
      )}

      <div className="flex-1 min-w-0">
        <h3 className="font-semibold text-gray-900 truncate">{item.name}</h3>
        <p className="text-sm text-gray-600 mt-0.5">
          {t("maxGuests", { count: item.maxGuests })}
          {" • "}
          {nightlyRateLabel}
        </p>
        <p className="text-sm text-gray-500 mt-0.5">
          {t("totalUnits", { count: item.totalUnits })}
        </p>
      </div>

      <span className="text-sm text-blue-600 flex-shrink-0" aria-hidden="true">
        {t("edit")} →
      </span>
    </Link>
  );
}
