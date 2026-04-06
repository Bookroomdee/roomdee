"use client";
import OAuthButton from "./OAuthButton";

const OAUTH_PROVIDERS = [
  { provider: "google" as const, labelKey: "googleLogin" },
  // { provider: "facebook" as const, labelKey: "facebookLogin" },
  // { provider: "line" as const, labelKey: "lineLogin" },
] as const;

type Props = {
  next?: string;
};

export default function OAuthButtons({ next }: Props) {
  return (
    <>
      {OAUTH_PROVIDERS.map(({ provider, labelKey }) => (
        <OAuthButton key={provider} provider={provider} labelKey={labelKey} next={next} />
      ))}
    </>
  );
}
