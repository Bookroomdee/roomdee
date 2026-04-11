export type RegisterResult =
  | { success: true; email: string }
  | { success: false; error: "invalidTurnstile" | "serverError" | "validationError" };

export type LoginResult = {
  success: false;
  error: "invalidCredentials" | "invalidTurnstile" | "serverError";
};

export type ForgotPasswordResult =
  | { success: true }
  | { success: false; error: "invalidTurnstile" };

export type ResetPasswordResult =
  | { success: true }
  | { success: false; error: "resetLinkExpired" | "validationError" | "resetPasswordFailed" };

export type ProvisionResult =
  | { success: true }
  | { success: false; error: "unauthenticated" | "serverError" };
