import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useTripTravellerPassports } from "@/hooks/useTripTravellerPassports";
import { useEntryRequirements, type EntryRequirementDoc } from "@/hooks/useEntryRequirements";
import { isPassportDoc } from "@/lib/entryForms";

/**
 * Entry requirements for the signed-in traveller on this trip: destination,
 * their passports, and the result with verified arrival cards merged in.
 * One place, so the Bookings banner, the Visa & entry panel and the counts
 * always agree.
 */
export function useMyEntryRequirements(tripId: string) {
  const { user, profile } = useAuth();

  const { data: trip } = useQuery({
    queryKey: ["trip-destination-iso", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trips")
        .select("destination_country_iso")
        .eq("id", tripId)
        .single();
      if (error) throw error;
      return data as { destination_country_iso: string | null };
    },
    enabled: !!user && !!tripId,
  });

  const { data: passports } = useTripTravellerPassports(tripId);
  const myPassports = useMemo(
    () => (passports ?? []).filter((p) => p.user_id === user?.id),
    [passports, user?.id],
  );
  const profileNationality = profile?.nationality_iso?.toUpperCase() ?? null;
  const nationalities = useMemo(() => {
    const all = [...myPassports.map((p) => p.nationality_iso?.toUpperCase()), profileNationality];
    return Array.from(new Set(all.filter((n): n is string => !!n)));
  }, [myPassports, profileNationality]);
  const primaryNationality = myPassports[0]?.nationality_iso?.toUpperCase() ?? profileNationality;

  const destIso = trip?.destination_country_iso?.toUpperCase() ?? null;
  const hasNationality = nationalities.length > 0;
  const query = useEntryRequirements({
    tripId,
    enabled: hasNationality && !!destIso,
    destinationIso: destIso,
    nationalities,
  });

  return { query, destIso, hasDestIso: !!destIso, nationalities, primaryNationality, hasNationality };
}

/**
 * Required documents still to sort out: not confirmed with "Done" and not
 * uploaded. The passport is left out: everyone travelling has one, and
 * counting it made the banner say "1 required document" over a panel that
 * said all clear.
 */
export function pendingRequiredDocs(
  docs: EntryRequirementDoc[],
  done: Set<string>,
): EntryRequirementDoc[] {
  return docs.filter((d) => d.mandatory && !isPassportDoc(d) && !done.has(d.name.toLowerCase()));
}
