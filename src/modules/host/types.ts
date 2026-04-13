export type CreateRoomTypeResult =
  | { success: true; roomTypeId: string }
  | {
      success: false;
      error: "unauthenticated" | "validationError" | "forbidden" | "serverError";
      fieldErrors?: Record<string, string>;
    };
