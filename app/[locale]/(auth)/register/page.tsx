import type { Metadata } from "next";
import { RegisterForm } from "@/modules/auth"; // ← ผ่าน index.ts

export const metadata: Metadata = {
  title: "Create Account — RoomDee",
};

export default function RegisterPage() {
  return <RegisterForm />;
}
