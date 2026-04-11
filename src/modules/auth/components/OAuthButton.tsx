"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createClient } from "@/shared/lib/supabase/client";
import { clientEnv } from "@/config/env.client";

type Provider = "google";
type Props = {
  provider: Provider;
  labelKey: string;
  next?: string;
};

export default function OAuthButton({ provider, labelKey, next }: Props) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setIsPending(true);
    setError(null);

    const supabase = createClient();
    const callbackBase = `${clientEnv.NEXT_PUBLIC_APP_URL}/${locale}/callback`;
    const redirectTo = next ? `${callbackBase}?next=${encodeURIComponent(next)}` : callbackBase;

    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo },
    });

    if (oauthError) {
      // signInWithOAuth redirects the browser on success — only reaches here on failure
      setError(t("oauthError"));
      setIsPending(false);
    }
    // On success: browser is already navigating away — no need to reset isPending
  }

  return (
    <div>
      <button type="button" onClick={handleClick} disabled={isPending}>
        {isPending ? t("oauthPending") : t(labelKey)}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
