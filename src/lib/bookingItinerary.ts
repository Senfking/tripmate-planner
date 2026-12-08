// Bookings feed the itinerary in the database: the attachments trigger
// `trg_attachments_sync_itinerary` (migration 20261208120000) creates, moves
// and removes the itinerary items of every booking with dates. The client
// never inserts those items itself. It only refreshes its caches and tells
// the user where the booking landed.

import type { QueryClient } from "@tanstack/react-query";
import { format, parseISO, isValid } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export interface BookingItineraryItem {
  id: string;
  day_date: string;
  start_time: string | null;
  title: string;
  source_attachment_id: string | null;
}

/** Itinerary items the database made for these bookings, earliest first. */
export async function fetchBookingItineraryItems(attachmentIds: string[]): Promise<BookingItineraryItem[]> {
  if (attachmentIds.length === 0) return [];
  const { data, error } = await supabase
    .from("itinerary_items")
    .select("id, day_date, start_time, title, source_attachment_id")
    .in("source_attachment_id", attachmentIds)
    .order("day_date")
    .order("start_time", { nullsFirst: false });
  if (error) throw error;
  return (data ?? []) as BookingItineraryItem[];
}

/** Every cache that shows itinerary items for a trip. */
export function invalidateItineraryCaches(qc: QueryClient, tripId: string) {
  qc.invalidateQueries({ queryKey: ["itinerary", tripId] });
  qc.invalidateQueries({ queryKey: ["itinerary-items-summary", tripId] });
  qc.invalidateQueries({ queryKey: ["itinerary-items-for-expenses", tripId] });
  qc.invalidateQueries({ queryKey: ["global-itinerary"] });
}

function dayLabel(day: string) {
  const d = parseISO(day);
  return isValid(d) ? format(d, "EEE d MMM") : day;
}

/** "Flight Dubai → Bangkok · Sun 30 Nov · 05:20" */
export function describeItineraryItem(item: Pick<BookingItineraryItem, "day_date" | "start_time" | "title">) {
  return [item.title, dayLabel(item.day_date), item.start_time?.slice(0, 5)].filter(Boolean).join(" · ");
}

/**
 * One toast for what a booking added to the itinerary, with a shortcut to it.
 * Stays quiet when nothing was added (no dates, or already there).
 */
export function announceItineraryItems(
  items: BookingItineraryItem[],
  opts: { tripId: string; navigate: (to: string) => void },
) {
  if (items.length === 0) return;
  const first = describeItineraryItem(items[0]);
  const more = items.length > 1 ? ` and ${items.length - 1} more` : "";
  toast.success("Added to the itinerary", {
    description: `${first}${more}`,
    action: {
      label: "View",
      onClick: () => opts.navigate(`/app/trips/${opts.tripId}/itinerary`),
    },
  });
}
