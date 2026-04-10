import { z } from "zod";

export const forgotPasswordSchema = z.object({
  // .max(254) = RFC 5321 practical maximum for email addresses
  email: z.string().email().max(254),
});

// Password rules mirror the client-side validation in ResetPasswordForm.
// Kept in one place so server action and future tests share the same constraints.
export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8)
      .max(128)
      .regex(/[A-Z]/, "Must contain uppercase")
      .regex(/[0-9]/, "Must contain number")
      .regex(/[!@#$%^&*]/, "Must contain special character"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });
