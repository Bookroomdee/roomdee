import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Forgot Password — RoomDee",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
