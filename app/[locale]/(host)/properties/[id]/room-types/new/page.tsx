import { getTranslations } from "next-intl/server";
import RoomTypeForm from "@/modules/host/components/RoomTypeForm";

export default async function NewRoomTypePage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { id: propertyId } = await params;
  const t = await getTranslations("roomType");

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-8">{t("pageTitle")}</h1>
      <RoomTypeForm propertyId={propertyId} />
    </div>
  );
}
