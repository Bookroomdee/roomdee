import type { BookingStatus, Currency } from "@/shared/types";

export type GuestBooking = {
  id: string;
  checkIn: string; // date string "YYYY-MM-DD"
  checkOut: string; // date string "YYYY-MM-DD"
  status: BookingStatus;
  totalAmount: string;
  currency: Currency;
  propertyId: string;
  propertyName: string;
  thumbnailUrl: string | null;
};

export type GetGuestBookingsResult = {
  bookings: GuestBooking[];
  total: number;
};
