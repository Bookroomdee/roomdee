export type RegisterResult =
  | { success: true; email: string }
  | { success: false; error: "duplicate_email" | "invalid_turnstile" | "server_error" };
