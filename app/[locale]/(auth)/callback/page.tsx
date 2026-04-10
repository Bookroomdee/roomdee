"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRouter, Link } from "@/shared/lib/i18n/routing";
import { createClient } from "@/shared/lib/supabase/client";
import { provisionOAuthUser } from "@/modules/auth/actions/provision-oauth-user";

type PageState = "loading" | "error";

function isValidNext(path: string | null): path is string {
  if (!path) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  return /^\/[^/\\]/.test(decoded) || decoded === "/";
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("callback");
  const nextPath = searchParams.get("next");
  const [state, setState] = useState<PageState>("loading");

  useEffect(() => {
    // ── 1. Detect OAuth provider error (e.g. user cancelled) ─────────────
    // Any value in ?error= means the provider returned an error — show error UI.
    // We reject all ?error= values (not just known ones) because an unknown error
    // code is still an error, and we never render the raw param value to the user.
    if (searchParams.get("error")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState("error");
      return;
    }

    const supabase = createClient();
    let unsubscribe: (() => void) | undefined;

    async function run() {
      // ── 2. Handle race: PKCE code may already be exchanged before listener fires ──
      // NOTE: getSession() is used here CLIENT-SIDE only to detect if the code
      // exchange already completed before onAuthStateChange could be registered.
      // This is NOT an auth decision — identity verification happens in
      // provisionOAuthUser() which calls supabase.auth.getUser() server-side.
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session) {
        const result = await provisionOAuthUser();
        if (!result.success) {
          setState("error");
          return;
        }
        router.replace(isValidNext(nextPath) ? nextPath : "/");
        return;
      }

      // ── 3. Listen for Supabase to complete the PKCE code exchange ───────
      // IMPORTANT: onAuthStateChange callback MUST be synchronous.
      // The callback runs inside an exclusive lock — any Supabase call
      // inside an async callback can deadlock (Supabase auth-js v2 @deprecated warning).
      // Solution: sync callback fires, IIFE schedules async work outside the lock.
      const { data } = supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_IN") {
          data.subscription.unsubscribe();
          void (async () => {
            const result = await provisionOAuthUser();
            if (!result.success) {
              setState("error");
              return;
            }
            router.replace(isValidNext(nextPath) ? nextPath : "/");
          })();
        }
      });

      unsubscribe = data.subscription.unsubscribe;
    }

    // CRIT-001: wrap run() in .catch() so any unhandled throw (network error,
    // unexpected exception) shows error UI instead of leaving user on infinite loading.
    run().catch(() => setState("error"));

    return () => unsubscribe?.();
    // searchParams is stable — included to satisfy exhaustive-deps lint rule
  }, [router, nextPath, searchParams]);

  if (state === "error") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-lg font-semibold">{t("errorTitle")}</p>
        <p className="text-sm text-gray-500">{t("errorMessage")}</p>
        <Link href="/login" className="text-sm underline">
          {t("backToLogin")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center">
      {/* Loading spinner */}
      <div className="flex flex-col items-center gap-3">
        <div
          className="h-8 w-8 animate-spin rounded-full border-4 border-gray-200 border-t-gray-800"
          aria-hidden="true"
        />
        <p className="text-sm text-gray-500">{t("loading")}</p>
      </div>
    </div>
  );
}
