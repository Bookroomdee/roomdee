import type { Metadata } from "next";
import { LoginForm } from "@/modules/auth";

export const metadata: Metadata = {
  title: "Log In — RoomDee",
};

export default function LoginPage() {
  return <LoginForm />;
}
