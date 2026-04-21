import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/shared/lib/supabase/server";
import { getAmenities } from "@/modules/host/queries/get-amenities";
import { getHostProfileOrThrow } from "@/modules/host/queries/get-host-profile-or-throw";
import { PropertyForm } from "@/modules/host/components/PropertyForm";
import type { Locale } from "@/shared/types";

type Props = { params: Promise<{ locale: Locale }> };

export default async function NewPropertyPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations("host.createProperty");

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) redirect(`/${locale}/login?next=/${locale}/properties/new`);

  // Narrow catch to HOST_PROFILE_NOT_FOUND only.
  // A broad catch would redirect on DB errors too — misleading UX for transient failures.
  let isHost = false;
  try {
    await getHostProfileOrThrow(user.id);
    isHost = true;
  } catch (err) {
    if (err instanceof Error && err.message === "HOST_PROFILE_NOT_FOUND") {
      redirect(`/${locale}/account/become-host`);
    }
    throw err; // unexpected DB error — let Next.js error boundary handle it
  }
  if (!isHost) redirect(`/${locale}/account/become-host`);

  const amenities = await getAmenities(locale);

  return (
    <div>
      <header className="border-b px-4 py-4">
        <h1 className="text-2xl font-bold">{t("pageTitle")}</h1>
      </header>
      <PropertyForm amenities={amenities} locale={locale} />
    </div>
  );
}
