import { redirect } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { createClient } from "@/shared/lib/supabase/server";
import { db } from "@/shared/db";
import { roomTypes } from "@/shared/db/schema/room-type";
import { properties } from "@/shared/db/schema/property";
import { hostProfiles } from "@/shared/db/schema/user";
import { getBasePricing } from "@/modules/host/queries/get-base-pricing";
import { BasePricingForm } from "@/modules/host/components/BasePricingForm";

type Props = {
  params: Promise<{
    locale: string;
    id: string; // property ID
    roomTypeId: string;
  }>;
};

export default async function PricingPage({ params }: Props) {
  const { locale, id: propertyId, roomTypeId } = await params;

  // 1. Auth — ดึง user จาก Supabase (host layout ทำ guard แล้ว แต่ต้อง double-check)
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/login`);
  }

  // 2. Ownership chain — roomType → property → hostProfile → user
  // ตรวจสอบว่า room type นี้อยู่ใน property ที่เป็นของ host คนนี้จริง
  const ownershipCheck = await db
    .select({ roomTypeId: roomTypes.id })
    .from(roomTypes)
    .innerJoin(properties, eq(roomTypes.propertyId, properties.id))
    .innerJoin(hostProfiles, eq(properties.hostId, hostProfiles.id))
    .where(
      and(
        eq(roomTypes.id, roomTypeId),
        eq(roomTypes.propertyId, propertyId),
        eq(hostProfiles.userId, user.id)
      )
    )
    .limit(1);

  if (ownershipCheck.length === 0) {
    // Redirect แทน 403 — ไม่ leak ว่า resource มีอยู่จริงหรือไม่
    redirect(`/${locale}/dashboard`);
  }

  // 3. Fetch existing pricing — อาจเป็น null ถ้ายังไม่เคยตั้งราคา
  const initialData = await getBasePricing(roomTypeId);

  return <BasePricingForm roomTypeId={roomTypeId} initialData={initialData} />;
}
