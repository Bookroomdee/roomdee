import type { Metadata } from "next";
import { ResetPasswordForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Reset Password — RoomDee",
};

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
