"use client";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/shared/lib/supabase/client";

type Provider = "google";
type Props = {
  provider: Provider;
  labelKey: string;
  next?: string;
};

export default function OAuthButton({ provider, labelKey, next }: Props) {
  const t = useTranslations("auth");
  const locale = useLocale();

  async function handleClick() {
    const supabase = createClient();

    const callbackBase = `${window.location.origin}/${locale}/callback`;

    const redirectTo = next ? `${callbackBase}?next=${encodeURIComponent(next)}` : callbackBase;

    await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo },
    });
  }

  return (
    <button type="button" onClick={handleClick}>
      {t(labelKey)}
    </button>
  );
}
