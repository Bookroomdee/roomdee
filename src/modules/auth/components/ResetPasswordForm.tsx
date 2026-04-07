"use client";

import { useState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { useRouter, Link } from "@/shared/lib/i18n/routing";
import { createClient } from "@/shared/lib/supabase/client";

type PageState = "loading" | "form" | "expired";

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

  const supabase = createClient();
  const [pageState, setPageState] = useState<PageState>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setPageState("form");
      }
    });

    const timeout = setTimeout(() => {
      setPageState((prev) => (prev === "loading" ? "expired" : prev));
    }, 5000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, [supabase]);

  async function handleSubmit(formData: FormData) {
    setError(null);

    const password = (formData.get("password") as string | null) ?? "";
    const confirmPassword = (formData.get("confirmPassword") as string | null) ?? "";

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

    const { error: updateError } = await supabase.auth.updateUser({ password });

    if (updateError) {
      setError(t("errors.resetPasswordFailed"));
      return;
    }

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
