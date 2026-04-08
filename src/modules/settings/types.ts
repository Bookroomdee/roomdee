export type ProfileState = {
  success: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

export type AvatarState = {
  success: boolean;
  avatarUrl?: string;
  error?: string;
};

export type PreferencesState = {
  success: boolean;
  redirectTo?: string;
  error?: string;
};

export type NotificationsState = {
  success: boolean;
  error?: string;
};

export type DeleteAccountState = {
  success: boolean;
  error?: string;
};

export type PasswordResetState = {
  success: boolean;
  error?: "rateLimitExceeded";
};

export type NotificationPrefs = {
  bookingConfirmations: boolean;
  messages: boolean;
  promotions: boolean;
};
