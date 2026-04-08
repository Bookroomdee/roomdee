"use client";

import { useRef, useEffect } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { Link } from "@/shared/lib/i18n/routing";
import { clientEnv } from "@/config/env.client";
import { sendForgotPasswordEmail } from "../actions/send-forgot-password-email";
import type { ForgotPasswordResult } from "../types";

function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");
  return (
    <button type="submit" disabled={pending}>
      {pending ? t("sendingResetLink") : t("sendResetLink")}
    </button>
  );
}

export default function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const turnstileRef = useRef<TurnstileInstance | undefined>(undefined);
  const [state, action] = useActionState<ForgotPasswordResult | null, FormData>(
    sendForgotPasswordEmail,
    null
  );

  // Reset Turnstile widget after a failed submission — the token is consumed on each
  // server-side verification attempt, so a stale token would cause every retry to fail.
  useEffect(() => {
    if (state?.success === false) {
      turnstileRef.current?.reset();
    }
  }, [state]);

  if (state?.success === true) {
    return (
      <div>
        <h1>{t("checkYourEmailTitle")}</h1>
        <p>{t("checkYourEmailMessage")}</p>
        <Link href="/login">{t("backToLogin")}</Link>
      </div>
    );
  }

  return (
    <form action={action}>
      <h1>{t("forgotPasswordTitle")}</h1>
      <p>{t("forgotPasswordSubtitle")}</p>
      <label htmlFor="email">{t("email")}</label>
      <input id="email" name="email" type="email" required></input>
      {clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
        <Turnstile
          ref={turnstileRef}
          siteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
          onExpire={() => turnstileRef.current?.reset()}
        />
      )}
      {state?.success === false && <p role="alert">{t(`errors.${state.error}`)}</p>}
      <SubmitButton />
      <Link href="/login">{t("backToLogin")}</Link>
    </form>
  );
}
