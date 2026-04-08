"use client";

import { useState, useEffect, useMemo } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { useRouter, Link } from "@/shared/lib/i18n/routing";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/shared/lib/supabase/client";

type PageState = "loading" | "form" | "expired";

// Separate component so useFormStatus() reads the parent <form> transition state.
// React 19 supports useFormStatus with async client functions (not just server actions).
function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");
  return (
    <button type="submit" disabled={pending}>
      {pending ? t("savingPassword") : t("savePassword")}
    </button>
  );
}

export default function ResetPasswordForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const searchParams = useSearchParams();

  // useMemo prevents createBrowserClient from being called on every render.
  // React StrictMode double-invokes components — without memoisation, two client
  // instances would each register an onAuthStateChange subscription (memory leak).
  const supabase = useMemo(() => createClient(), []);

  // Always initialise as "loading" — safe server-side default prevents hydration mismatch.
  // useSearchParams() returns null on the server, so reading it at component level would
  // produce "loading" on server but "form" on client → React hydration error.
  const [pageState, setPageState] = useState<PageState>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Read ?type=recovery on the client only — avoids server/client mismatch.
    // Set by the /auth/callback route after a successful PKCE code exchange.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (searchParams.get("type") === "recovery") setPageState("form");

    // Fallback for legacy hash-token flow — PASSWORD_RECOVERY fires if Supabase sends
    // a hash-based link instead of a PKCE ?code= link.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setPageState("form");
      }
    });

    // Last-resort guard: if still loading after 15 seconds, the link is expired or invalid.
    // When arriving via callback (?type=recovery), setPageState("form") runs above first — timeout never triggers.
    const timeout = setTimeout(() => {
      setPageState((prev) => (prev === "loading" ? "expired" : prev));
    }, 15000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, [supabase, searchParams]);

  async function handleSubmit(formData: FormData) {
    setError(null);

    const password = (formData.get("password") as string | null) ?? "";
    const confirmPassword = (formData.get("confirmPassword") as string | null) ?? "";

    // Client-side validation — maps to existing auth.validation.* i18n keys
    if (password.length < 8) {
      setError(t("validation.passwordMin"));
      return;
    }
    if (!/[A-Z]/.test(password)) {
      setError(t("validation.passwordUppercase"));
      return;
    }
    if (!/[0-9]/.test(password)) {
      setError(t("validation.passwordNumber"));
      return;
    }
    if (!/[!@#$%^&*]/.test(password)) {
      setError(t("validation.passwordSpecial"));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("validation.passwordMismatch"));
      return;
    }

    // Guard: verify a real recovery session exists before calling updateUser.
    // Without this, anyone can craft /reset-password?type=recovery and reach the form
    // without a valid session — updateUser would fail, but the form acts as a phishing surface.
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setPageState("expired");
      return;
    }

    // updateUser uses the shared browser client — recovery session is browser-only at this point
    const { error: updateError } = await supabase.auth.updateUser({ password });

    if (updateError) {
      setError(t("errors.resetPasswordFailed"));
      return;
    }

    // Supabase keeps the session active after updateUser — redirect to home directly
    router.push("/");
  }

  if (pageState === "loading") {
    return <p>{t("verifyingLink")}</p>;
  }

  if (pageState === "expired") {
    return (
      <div>
        <p role="alert">{t("errors.resetLinkExpired")}</p>
        <Link href="/forgot-password">{t("requestNewLink")}</Link>
      </div>
    );
  }

  return (
    <form action={handleSubmit}>
      <h1>{t("resetPasswordTitle")}</h1>

      <label htmlFor="password">{t("newPassword")}</label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="new-password"
        maxLength={128}
        required
      />

      <label htmlFor="confirmPassword">{t("confirmNewPassword")}</label>
      <input
        id="confirmPassword"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        maxLength={128}
        required
      />

      {error && <p role="alert">{error}</p>}

      <SubmitButton />
    </form>
  );
}
