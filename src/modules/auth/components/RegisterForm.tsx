"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Turnstile } from "@marsidev/react-turnstile";
import { clientEnv } from "@/config/env.client";
import { registerUser } from "@/modules/auth/actions/register-user";
import RegisterConfirmation from "./RegisterConfirmation";
import type { RegisterResult } from "@/modules/auth/types";

function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");

  return (
    <button type="submit" disabled={pending}>
      {pending ? t("submitting") : t("createAccount")}
    </button>
  );
}

export default function RegisterForm() {
  const t = useTranslations("auth");

  const [state, action] = useActionState<RegisterResult | null, FormData>(registerUser, null);

  if (state?.success) {
    return <RegisterConfirmation email={state.email} />;
  }

  return (
    <form action={action}>
      {/* Jonathan Joestar */}
      <label htmlFor="fullName">{t("fullName")}</label>
      <input id="fullName" name="fullName" type="text" required />

      {/* jonathan.joestar@gmail.com */}
      <label htmlFor="email">{t("email")}</label>
      <input id="email" name="email" type="email" required />

      {/* Password*/}
      <label htmlFor="password">{t("password")}</label>
      <input id="password" name="password" type="password" required />

      {/* Confirm Password */}
      <label htmlFor="confirmPassword">{t("confirmPassword")}</label>
      <input id="confirmPassword" name="confirmPassword" type="password" required />

      {/* Turnstile widget — submits cf-turnstile-response automatically */}
      {clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
        <Turnstile siteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY} />
      )}

      {/* Server-side error */}
      {state?.success === false && <p role="alert">{t(`errors.${state.error}`)}</p>}

      <SubmitButton />
    </form>
  );
}
