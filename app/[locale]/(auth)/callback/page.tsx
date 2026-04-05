"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/shared/lib/i18n/routing";
import { createClient } from "@/shared/lib/supabase/client";

function isValidNext(path: string | null): path is string {
  if (!path) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false; // malformed percent-encoding is always rejected
  }
  return /^\/[^/\\]/.test(decoded) || decoded === "/";
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  useEffect(() => {
    const supabase = createClient();
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        router.push(isValidNext(nextPath) ? nextPath : "/");
      }
    });
    return () => subscription.subscription.unsubscribe();
  }, [router, nextPath]);

  return <p>Completing login...</p>;
}
