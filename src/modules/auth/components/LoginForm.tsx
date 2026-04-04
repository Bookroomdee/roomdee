"use client";

import { useRef } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { Link } from "@/shared/lib/i18n/routing";
import { clientEnv } from "@/config/env.client";
import { loginUser } from "../actions/login-user";
import OAuthButtons from "./OAuthButtons";
import type { LoginResult } from "../types";

function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("auth");

  return (
    <button type="submit" disabled={pending}>
      {pending ? t("loggingIn") : t("loginButton")}
    </button>
  );
}

export default function LoginForm() {
  const t = useTranslations("auth");
  const SearchParams = useSearchParams();
  const next = SearchParams.get("next");
  const turnstileRef = useRef<TurnstileInstance | undefined>(undefined);

  const [state, action] = useActionState<LoginResult | null, FormData>(loginUser, null);

  return (
    <form action={action}>
      {next && <input type="hidden" name="next" value={next} />}

      <label htmlFor="email">{t("email")}</label>
      <input id="email" name="email" type="email" required />

      <label htmlFor="password">{t("password")}</label>
      <input id="password" name="password" type="password" required />

      <Link href="/forgot-password">{t("forgotPassword")}</Link>

      {clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
        <Turnstile
          ref={turnstileRef}
          siteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
          onExpire={() => turnstileRef.current?.reset()}
        />
      )}

      {state?.success === false && <p role="alert">{t(`errors.${state.error}`)}</p>}

      <SubmitButton />

      <OAuthButtons next={next ?? undefined} />

      <p>
        {t("noAccount")} <Link href="/register">{t("registerTitle")}</Link>
      </p>
    </form>
  );
}
