"use client";

import { useState, useEffect, useMemo } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { useRouter, Link } from "@/shared/lib/i18n/routing";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/shared/lib/supabase/client";
import { resetPassword } from "../actions/reset-password";
import type { ResetPasswordResult } from "../types";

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
  const [actionState, setActionState] = useState<ResetPasswordResult | null>(null);

  useEffect(() => {
    // Read ?type=recovery on the client only — avoids server/client mismatch.
    // Set by the /auth/callback route after a successful PKCE code exchange.
    // Guard: only promote from "loading" → "form", never demote from "expired" → "form".
    if (searchParams.get("type") === "recovery")
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPageState((prev) => (prev === "loading" ? "form" : prev));

    // Fallback for legacy hash-token flow — PASSWORD_RECOVERY fires if Supabase sends
    // a hash-based link instead of a PKCE ?code= link.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setPageState((prev) => (prev === "loading" ? "form" : prev));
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
    setActionState(null);

    // Client-side validation — immediate UX feedback before hitting the server.
    // Server action (reset-password.ts) re-validates with the same Zod schema.
    const password = (formData.get("password") as string | null) ?? "";
    const confirmPassword = (formData.get("confirmPassword") as string | null) ?? "";

    if (password.length < 8) {
      setActionState({ success: false, error: "validationError" });
      return;
    }
    if (!/[A-Z]/.test(password)) {
      setActionState({ success: false, error: "validationError" });
      return;
    }
    if (!/[0-9]/.test(password)) {
      setActionState({ success: false, error: "validationError" });
      return;
    }
    if (!/[!@#$%^&*]/.test(password)) {
      setActionState({ success: false, error: "validationError" });
      return;
    }
    if (password !== confirmPassword) {
      setActionState({ success: false, error: "validationError" });
      return;
    }

    // Server action: validates with Zod, checks session via getUser(), calls updateUser().
    const result = await resetPassword(null, formData);
    if (!result.success) {
      if (result.error === "resetLinkExpired") {
        setPageState("expired");
      } else {
        setActionState(result);
      }
      return;
    }

    // Sign out all sessions globally — prevents attacker's existing session
    // from remaining valid after the victim resets their password.
    await supabase.auth.signOut({ scope: "global" });
    router.push("/login");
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

      {actionState?.success === false && <p role="alert">{t(`errors.${actionState.error}`)}</p>}

      <SubmitButton />
    </form>
  );
}
