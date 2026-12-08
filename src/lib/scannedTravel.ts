// A scanned ticket (flight, train, hotel, event) becomes real bookings.
//
// scan-receipt returns `travel`: one entry per flight leg, stay or event,
// with the travel dates printed on the ticket (not the purchase date). When
// the expense is saved, each entry becomes an attachment with booking_data,
// carrying the ticket photo. The database trigger then puts it in the
// itinerary on the right day (see src/lib/bookingItinerary.ts).

import { supabase } from "@/integrations/supabase/client";
import { withAuthRetry } from "@/lib/safeQuery";
import { fetchBookingItineraryItems, type BookingItineraryItem } from "@/lib/bookingItinerary";
import type { Json } from "@/integrations/supabase/types";

export const TRAVEL_KINDS = ["flight", "transport", "hotel", "activity"] as const;
export type TravelKind = (typeof TRAVEL_KINDS)[number];

export interface ScannedTravel {
  kind: TravelKind;
  title: string | null;
  provider: string | null;
  reference: string | null;
  number: string | null;
  from: string | null;
  to: string | null;
  date: string | null;
  end_date: string | null;
  depart_time: string | null;
  arrive_time: string | null;
  arrives_next_day: boolean;
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const day = (v: unknown) => {
  const s = text(v, 10);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};
const time = (v: unknown) => {
  const s = text(v, 5);
  return s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null;
};

/** Validate what the scan returned. Anything malformed is dropped. */
export function parseScannedTravel(raw: unknown): ScannedTravel[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is Record<string, unknown> => !!t && typeof t === "object")
    .filter((t) => (TRAVEL_KINDS as readonly string[]).includes(t.kind as string))
    .map((t) => ({
      kind: t.kind as TravelKind,
      title: text(t.title, 200),
      provider: text(t.provider, 200),
      reference: text(t.reference, 120),
      number: text(t.number, 20),
      from: text(t.from, 200),
      to: text(t.to, 200),
      date: day(t.date),
      end_date: day(t.end_date),
      depart_time: time(t.depart_time),
      arrive_time: time(t.arrive_time),
      arrives_next_day: t.arrives_next_day === true,
    }))
    .filter((t) => t.date || t.end_date)
    .slice(0, 8);
}

/** "Bangkok (BKK)" -> "BKK"; "Bangkok" -> "bangkok". */
function placeKey(place: string | null) {
  if (!place) return null;
  const code = place.match(/\(([A-Z]{3})\)/)?.[1];
  return code ?? place.trim().toLowerCase();
}

/** What a booking card is called: "Bangkok Airways PG123", "Hotel Indigo". */
export function travelTitle(t: ScannedTravel): string {
  if (t.title) return t.title;
  if (t.provider && t.number) return `${t.provider} ${t.number}`;
  if (t.provider) return t.provider;
  if (t.from && t.to) return `${t.from} → ${t.to}`;
  return t.kind === "hotel" ? "Hotel" : t.kind === "activity" ? "Ticket" : "Trip";
}

/**
 * booking_data in the shape extract-booking-info writes, so the Bookings
 * cards, Arrivals and the itinerary trigger read it the same way.
 */
export function travelToBookingData(
  t: ScannedTravel,
  opts: { direction?: "outbound" | "return" | null; totalPrice?: string | null } = {},
): Record<string, unknown> {
  const isTrip = t.kind === "flight" || t.kind === "transport";
  return {
    booking_type: t.kind,
    title: travelTitle(t),
    provider: t.provider,
    booking_reference: t.reference,
    flight_number: isTrip ? t.number : null,
    flight_date: isTrip ? t.date : null,
    // A leg has no check-out: the itinerary would read it as a return date.
    check_in: t.date,
    check_out: isTrip ? null : t.end_date,
    departure: isTrip ? t.from : null,
    destination: isTrip ? t.to : t.to ?? t.from,
    departure_time: t.depart_time,
    arrival_time: t.arrive_time ? `${t.arrive_time}${t.arrives_next_day ? " +1 day" : ""}` : null,
    direction: opts.direction ?? null,
    total_price: opts.totalPrice ?? null,
    source: "expense_scan",
  };
}

/** Outbound / return for flight legs: a later leg back to the first origin is the return. */
export function legDirections(segments: ScannedTravel[]): ("outbound" | "return" | null)[] {
  const legs = segments.filter((s) => s.kind === "flight" || s.kind === "transport");
  if (legs.length < 2) return segments.map(() => null);
  const origin = placeKey(legs[0].from);
  let seenOutbound = false;
  return segments.map((s) => {
    if (s.kind !== "flight" && s.kind !== "transport") return null;
    if (!seenOutbound) { seenOutbound = true; return "outbound"; }
    return origin && placeKey(s.to) === origin ? "return" : "outbound";
  });
}

function fileExt(file: Blob & { name?: string }) {
  const fromName = file.name?.match(/\.([a-z0-9]{2,5})$/i)?.[1];
  if (fromName) return fromName.toLowerCase();
  if (file.type === "application/pdf") return "pdf";
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  return "jpg";
}

/**
 * Save each travel entry as a booking (with the ticket photo), link the
 * expense to the first itinerary item, and return what landed in the
 * itinerary. Throws on failure; the expense is already saved by then.
 */
export async function createBookingsFromTravel(params: {
  tripId: string;
  userId: string;
  expenseId: string;
  segments: ScannedTravel[];
  file?: (Blob & { name?: string }) | null;
  totalPrice?: string | null;
}): Promise<BookingItineraryItem[]> {
  const { tripId, userId, expenseId, segments, file } = params;
  if (segments.length === 0) return [];
  const directions = legDirections(segments);
  const ids: string[] = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const id = crypto.randomUUID();
    let filePath: string | null = null;
    if (file) {
      // One copy per booking: deleting one booking removes its own file only.
      const path = `trips/${tripId}/${id}/ticket.${fileExt(file)}`;
      const { error } = await supabase.storage
        .from("trip-attachments")
        .upload(path, file, { contentType: file.type || undefined });
      if (!error) filePath = path;
    }
    await withAuthRetry(async () => {
      const { error } = await supabase.from("attachments").insert({
        id,
        trip_id: tripId,
        type: seg.kind,
        title: travelTitle(seg),
        file_path: filePath,
        notes: "From a scanned ticket in Expenses",
        created_by: userId,
        is_private: false,
        booking_data: travelToBookingData(seg, {
          direction: directions[i],
          totalPrice: i === 0 ? params.totalPrice ?? null : null,
        }) as Json,
      });
      // 23505: a retry of an insert that already went through.
      if (error && error.code !== "23505") throw error;
    }, { name: "createBookingsFromTravel", context: { trip_id: tripId, expense_id: expenseId }, userId });
    ids.push(id);
  }

  const items = await fetchBookingItineraryItems(ids);
  if (items[0]) {
    // The itinerary card shows what was paid for it.
    await supabase
      .from("expenses")
      .update({ itinerary_item_id: items[0].id })
      .eq("id", expenseId)
      .is("itinerary_item_id", null);
  }
  return items;
}
