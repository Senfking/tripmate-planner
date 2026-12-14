import { startOfDay } from "date-fns";
import { parseDate, str } from "@/components/bookings/BookingVisual";

type Booking = {
  type: string;
  created_at: string;
  booking_data?: unknown;
};

/** Booking types whose order on screen follows their dates. */
export const DATED_TYPES = new Set(["flight", "hotel", "activity", "transport"]);

/** When a booking starts and ends, from its extracted details (null if unknown). */
export function bookingWhen(b: Booking): { start: Date; end: Date } | null {
  const data = b.booking_data && typeof b.booking_data === "object" ? (b.booking_data as Record<string, unknown>) : null;
  if (!data) return null;
  const travel = b.type === "flight" || b.type === "transport";
  const start = travel
    ? parseDate(data.flight_date) ?? parseDate(data.check_in)
    : parseDate(data.check_in) ?? parseDate(data.flight_date);
  if (!start) return null;
  // Same-day flights in departure order ("14:35").
  const time = str(data.departure_time)?.match(/^(\d{1,2}):(\d{2})/);
  if (time && start.getHours() === 0 && start.getMinutes() === 0) {
    start.setHours(Number(time[1]), Number(time[2]));
  }
  const end = parseDate(data.check_out) ?? start;
  return { start, end: end < start ? start : end };
}

/**
 * Bookings in the order people need them: the next one first, then later
 * ones; bookings without a date after those; past ones (finished before
 * today) separately, most recent first.
 */
export function orderBookings<T extends Booking>(items: T[], now = new Date()): { current: T[]; past: T[] } {
  const today = startOfDay(now);
  const dated: { item: T; start: number }[] = [];
  const undated: T[] = [];
  const past: { item: T; start: number }[] = [];
  for (const item of items) {
    const when = bookingWhen(item);
    if (!when) undated.push(item);
    else if (when.end < today) past.push({ item, start: when.start.getTime() });
    else dated.push({ item, start: when.start.getTime() });
  }
  undated.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return {
    current: [...dated.sort((a, b) => a.start - b.start).map((d) => d.item), ...undated],
    past: past.sort((a, b) => b.start - a.start).map((d) => d.item),
  };
}
