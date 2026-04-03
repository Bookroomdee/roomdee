export type RegisterResult =
  | { success: true; email: string }
  | { success: false; error: "duplicateEmail" | "invalidTurnstile" | "serverError" };
