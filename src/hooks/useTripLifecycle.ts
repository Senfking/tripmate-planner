import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ensureFreshSession } from "@/lib/sessionRefresh";

type TripPatch = {
  tentative_start_date?: string | null;
  tentative_end_date?: string | null;
  ended_at?: string | null;
};

type TripDates = { tentative_start_date: string | null; tentative_end_date: string | null };

/** Today's date as yyyy-MM-dd in the user's timezone. */
export const todayIso = () => format(new Date(), "yyyy-MM-dd");

/** A trip is over when the group ended it, or its end date has passed. */
export function isTripEnded(trip: { tentative_end_date?: string | null; ended_at?: string | null } | null | undefined) {
  if (!trip) return false;
  if (trip.ended_at) return true;
  return !!trip.tentative_end_date && trip.tentative_end_date < todayIso();
}

/** Ending makes sense once the trip has started (or has no dates yet). */
export function canEndTrip(trip: (TripDates & { ended_at?: string | null }) | null | undefined) {
  if (!trip || isTripEnded(trip)) return false;
  return !trip.tentative_start_date || trip.tentative_start_date <= todayIso();
}

/**
 * Trip date edits and End / Reopen. Updates the shared ["trip", tripId]
 * cache synchronously (merging into the full row) before confirming from the
 * server, so the hero and dashboard switch state without a refetch flash.
 */
export function useTripLifecycle(tripId: string | undefined) {
  const qc = useQueryClient();

  const write = async (patch: TripPatch) => {
    if (!tripId) throw new Error("Missing trip id");
    await ensureFreshSession();
    const { data, error } = await supabase.from("trips").update(patch).eq("id", tripId).select("id");
    if (error) throw error;
    if (!data || data.length === 0) throw new Error("Trip was not updated");
    return patch;
  };

  const applied = (patch: TripPatch) => {
    qc.setQueryData(["trip", tripId], (old: Record<string, unknown> | undefined) => (old ? { ...old, ...patch } : old));
    qc.invalidateQueries({ queryKey: ["trip", tripId] });
    qc.invalidateQueries({ queryKey: ["trips"] });
  };

  const updateDates = useMutation({
    mutationFn: ({ start, end }: { start: string | null; end: string | null }) =>
      write({ tentative_start_date: start, tentative_end_date: end }),
    onSuccess: (patch) => {
      applied(patch);
      toast.success("Trip dates updated");
    },
    onError: () => toast.error("Couldn't update the dates. Please try again."),
  });

  const endTrip = useMutation({
    mutationFn: (trip: TripDates) => {
      const today = todayIso();
      const patch: TripPatch = { ended_at: new Date().toISOString() };
      // Ending early moves the end date to today so the range stays truthful.
      if (!trip.tentative_end_date || trip.tentative_end_date > today) patch.tentative_end_date = today;
      return write(patch);
    },
    onSuccess: (patch) => {
      applied(patch);
      toast.success("Trip ended. Time to settle up!");
    },
    onError: () => toast.error("Couldn't end the trip. Please try again."),
  });

  const reopenTrip = useMutation({
    mutationFn: () => write({ ended_at: null }),
    onSuccess: (patch) => {
      applied(patch);
      toast.success("Trip reopened");
    },
    onError: () => toast.error("Couldn't reopen the trip. Please try again."),
  });

  return { updateDates, endTrip, reopenTrip };
}
