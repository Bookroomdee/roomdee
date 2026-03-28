"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { useRouter } from "@/shared/lib/i18n/routing";
import { createClient } from "@/shared/lib/supabase/client";

export default function AuthCallbackPage() {
  const router = useRouter();
  const params = useParams();
  const locale = (params.locale as string) ?? "th";

  useEffect(() => {
    const supabase = createClient();
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        // useRouter from i18n routing prepends the current locale automatically
        router.push("/");
      }
    });
    return () => subscription.subscription.unsubscribe();
  }, [router, locale]);

  return <p>Completing login...</p>;
}
