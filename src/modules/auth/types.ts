export type RegisterResult =
  | { success: true; email: string }
  | { success: false; error: "invalidTurnstile" | "serverError" | "validationError" };

export type LoginResult = {
  success: false;
  error: "invalidCredentials" | "invalidTurnstile" | "serverError";
};
