import { Suspense } from "react";
import type { Metadata } from "next";
import { ResetPasswordForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Reset Password — RoomDee",
};

export default function ResetPasswordPage() {
  // <Suspense> is required because ResetPasswordForm calls useSearchParams().
  // Without it, Next.js throws at build time and the route opts out of static rendering.
  // fallback={null} is safe — ResetPasswordForm renders its own "Verifying link…" loading state.
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
