import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  ChevronRight,
  AlertCircle,
  Plus,
  CheckCircle2,
  ShieldAlert,
  FileText,
  Loader2,
} from "lucide-react";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { countryName } from "@/lib/countries";
import { useTripTravellerPassports } from "@/hooks/useTripTravellerPassports";
import {
  useEntryRequirements,
  useEntryReqAcks,
  type EntryRequirementDoc,
  type EntryRequirementsResult,
} from "@/hooks/useEntryRequirements";
import { isPassportDoc } from "@/lib/entryForms";

interface TravellersSectionProps {
  tripId: string;
  myRole?: string;
}

interface MemberLite {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  nationalityIso: string | null;
}

function getInitial(name: string | null | undefined) {
  return (name || "?").charAt(0).toUpperCase();
}

// Required things to do before travelling: mandatory documents except the
// passport (everyone has one), plus a pre-arrival form the AI named only in
// entry_form_required. Mirrors the Visa & entry panel in Bookings.
function requiredDocs(data: EntryRequirementsResult | undefined): EntryRequirementDoc[] {
  if (!data) return [];
  const docs = (data.documents_needed ?? []).filter((d) => d.mandatory && !isPassportDoc(d));
  const form = data.entry_form_required?.type?.trim();
  if (form && !docs.some((d) => d.name.toLowerCase().includes(form.toLowerCase()))) {
    docs.push({ name: form, mandatory: true, url: data.entry_form_required?.url });
  }
  return docs;
}

// "Thailand Digital Arrival Card (TDAC)" → "TDAC", so the subtitle fits.
function shortDocName(name: string): string {
  return name.match(/\(([^)]{2,12})\)\s*$/)?.[1] ?? name;
}

/**
 * Compact "Entry & visa" card on the trip dashboard.
 *
 * Goes one step further than just linking to Bookings & Docs: it actually
 * fetches the entry-requirements result for this trip + the current user's
 * passport, so the dashboard can immediately reflect status:
 *   - "All clear" (no visa, no docs)
 *   - "Visa required" / N required documents
 *   - "Add nationality" CTA when missing
 *
 * Tapping the card always deep-links to the visa block in Bookings & Docs
 * for the full experience.
 */
export function TravellersSection({ tripId, myRole: _myRole }: TravellersSectionProps) {
  const { user, profile } = useAuth();
  const userId = user?.id;
  const navigate = useNavigate();

  const { data: members } = useQuery({
    queryKey: ["trip-travellers-members-v4", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_members")
        .select("user_id, joined_at")
        .eq("trip_id", tripId)
        .order("joined_at");
      if (error) throw error;
      const ids = data.map((m) => m.user_id);
      if (ids.length === 0) return [] as MemberLite[];

      const { data: pub } = await supabase.rpc("get_public_profiles", { _user_ids: ids });

      const pubMap = new Map(
        pub?.map((p) => [
          p.id,
          {
            name: p.display_name || "Member",
            avatar: p.avatar_url ?? null,
            nationality: (p.nationality_iso as string | null) ?? null,
          },
        ]) ?? [],
      );

      return data.map<MemberLite>((m) => ({
        userId: m.user_id,
        displayName: pubMap.get(m.user_id)?.name ?? "Member",
        avatarUrl: pubMap.get(m.user_id)?.avatar ?? null,
        nationalityIso: pubMap.get(m.user_id)?.nationality ?? null,
      }));
    },
    enabled: !!tripId,
  });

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
    enabled: !!tripId,
  });

  // The dashboard card is happy with the user's nationality from either the
  // trip-level passport row OR their profile-level nationality_iso.
  const { data: passports } = useTripTravellerPassports(tripId);

  const destIso = trip?.destination_country_iso?.toUpperCase() ?? null;
  const destName = destIso ? countryName(destIso) : null;
  const profileNatIso = profile?.nationality_iso?.toUpperCase() ?? null;

  const myMember = (members ?? []).find((m) => m.userId === userId);
  const myNatIso =
    profileNatIso ??
    (passports ?? []).find((p) => p.user_id === userId && p.is_primary)?.nationality_iso?.toUpperCase() ??
    (passports ?? []).find((p) => p.user_id === userId)?.nationality_iso?.toUpperCase() ??
    myMember?.nationalityIso?.toUpperCase() ??
    null;
  const myNatName = myNatIso ? countryName(myNatIso) : null;

  const hasMyNat = !!myNatIso;
  const canFetchReqs = hasMyNat && !!destIso;

  const missingMembers = useMemo(
    () => (members ?? []).filter((m) => (m.userId === userId ? !hasMyNat : !m.nationalityIso)),
    [members, userId, hasMyNat],
  );
  const missingCount = missingMembers.length;

  // Passing the destination and nationality merges in the verified arrival
  // card (e.g. Thailand's TDAC), which the AI answer can miss.
  const { data: entryData, isLoading: entryLoading } = useEntryRequirements({
    tripId,
    enabled: canFetchReqs,
    destinationIso: destIso ?? undefined,
    nationalities: myNatIso ? [myNatIso] : undefined,
  });

  // What's already sorted: marked Done in Bookings, or uploaded there as a
  // visa & entry document under the requirement's name.
  const { data: acks } = useEntryReqAcks(tripId);
  const { data: uploadedEntryDocs } = useQuery({
    queryKey: ["entry-uploaded-names", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attachments")
        .select("title")
        .eq("trip_id", tripId)
        .eq("type", "visa");
      if (error) throw error;
      return (data ?? []).map((r) => (r.title ?? "").toLowerCase()).filter(Boolean);
    },
    enabled: canFetchReqs,
  });
  const { required, pending } = useMemo(() => {
    const done = new Set([
      ...(acks ?? []).map((a) => a.requirement_name.toLowerCase()),
      ...(uploadedEntryDocs ?? []),
    ]);
    const req = requiredDocs(entryData);
    return { required: req, pending: req.filter((d) => !done.has(d.name.toLowerCase())) };
  }, [entryData, acks, uploadedEntryDocs]);

  // Derive a compact status the card can show directly, instead of the
  // generic "View" pill that gives no information.
  type Status =
    | { kind: "loading" }
    | { kind: "all-clear" }
    | { kind: "visa-required"; docCount: number }
    | { kind: "docs-required"; docCount: number; visaFree: boolean; firstDoc: string }
    | { kind: "ready"; visaFree: boolean; doneCount: number }
    | { kind: "unknown" };

  const status: Status | null = useMemo(() => {
    if (!hasMyNat) return null;
    if (entryLoading) return { kind: "loading" };
    if (!entryData) return { kind: "unknown" };

    const visaState = entryData.visa_required;
    const visaFree = visaState === "no";

    // Everything required is done (visa included, when one is needed).
    if (required.length > 0 && pending.length === 0) {
      return { kind: "ready", visaFree, doneCount: required.length };
    }
    if (visaState === "yes") {
      return { kind: "visa-required", docCount: pending.length };
    }
    // No visa doesn't mean nothing to do: an arrival card (TDAC and the like)
    // is still required, so it shows as a to-do.
    if (pending.length > 0) {
      return { kind: "docs-required", docCount: pending.length, visaFree, firstDoc: pending[0].name };
    }
    if (visaFree) return { kind: "all-clear" };
    return { kind: "unknown" };
  }, [hasMyNat, entryLoading, entryData, required, pending]);

  const goToVisa = () => {
    navigate(`/app/trips/${tripId}/bookings#visa-entry-section`);
  };

  // Opens the nationality editor directly, not just the More page.
  const goToProfile = () => {
    navigate("/app/more?edit=nationality");
  };

  // Every state but "checking" opens the full Visa & entry details, so the
  // "View" pill and "All clear" lead somewhere too.
  const opensFullDetails = !!status && status.kind !== "loading";
  const handleCardClick = () => {
    if (!hasMyNat) goToProfile();
    else if (opensFullDetails) goToVisa();
  };

  // No destination resolved yet — render nothing rather than a useless card.
  if (!destIso) return null;

  const statusPill = (() => {
    if (!status) {
      return (
        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#0D9488]/10 text-[#0D9488] px-2.5 py-1 text-[11px] font-semibold">
          <Plus className="h-3 w-3" />
          Add
        </span>
      );
    }
    switch (status.kind) {
      case "loading":
        return (
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-muted text-muted-foreground px-2.5 py-1 text-[11px] font-semibold">
            <Loader2 className="h-3 w-3 animate-spin" />
            Checking
          </span>
        );
      case "all-clear":
        return (
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-1 text-[11px] font-semibold">
            <CheckCircle2 className="h-3 w-3" />
            All clear
          </span>
        );
      case "visa-required":
        return (
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-1 text-[11px] font-semibold dark:bg-amber-950/40 dark:text-amber-300">
            <ShieldAlert className="h-3 w-3" />
            Visa needed
          </span>
        );
      case "docs-required":
        return (
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-1 text-[11px] font-semibold dark:bg-amber-950/40 dark:text-amber-300">
            <FileText className="h-3 w-3" />
            {status.docCount} to do
          </span>
        );
      case "ready":
        return (
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-1 text-[11px] font-semibold">
            <CheckCircle2 className="h-3 w-3" />
            Ready
          </span>
        );
      case "unknown":
      default:
        return (
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-muted text-muted-foreground px-2.5 py-1 text-[11px] font-semibold">
            View
          </span>
        );
    }
  })();

  const subtitle = (() => {
    if (!hasMyNat) return "Add it to your profile to get personalized visa guidance";
    if (!status || status.kind === "loading")
      return `Checking entry rules for ${myNatName} passport holders…`;
    switch (status.kind) {
      case "all-clear":
        return `No visa needed for ${myNatName} passport holders`;
      case "visa-required":
        return status.docCount > 0
          ? `Visa required · ${status.docCount} document${status.docCount === 1 ? "" : "s"} to prepare`
          : `Visa required for ${myNatName} passport holders`;
      case "docs-required": {
        const first = shortDocName(status.firstDoc);
        const what = status.docCount > 1 ? `${first} and ${status.docCount - 1} more` : `${first} required`;
        return status.visaFree ? `No visa needed · ${what}` : what;
      }
      case "ready":
        return status.visaFree
          ? `No visa needed · ${status.doneCount === 1 ? `${shortDocName(required[0].name)} done` : "everything's done"}`
          : "Visa and documents done";
      case "unknown":
      default:
        return `Visa & entry rules for ${myNatName} passport holders`;
    }
  })();

  const title = hasMyNat ? `Entry to ${destName}` : "Set your nationality";
  const allClearPassportLine = entryData?.passport_validity
    ? `Passport: ${entryData.passport_validity}`
    : "Passport: carry a valid passport";
  const isInteractive = !hasMyNat || opensFullDetails;

  return (
    <div
      role={isInteractive ? "button" : undefined}
      tabIndex={isInteractive ? 0 : undefined}
      onClick={handleCardClick}
      onKeyDown={(e) => {
        if (!isInteractive) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleCardClick();
        }
      }}
      id="travellers-section"
      className={`w-full text-left bg-white rounded-2xl shadow-sm border border-gray-100 p-4 transition-all ${isInteractive ? "hover:shadow-md active:opacity-80 cursor-pointer" : "cursor-default"}`}
    >
      <div className="flex items-center gap-3">
        {/* Route visual: my flag → destination flag */}
        <div className="flex items-center gap-1.5 shrink-0">
          {hasMyNat ? (
            <CountryFlag code={myNatIso!} size={28} />
          ) : (
            <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center">
              <Plus className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
          )}
          <ChevronRight className="h-3 w-3 text-muted-foreground" />
          <CountryFlag code={destIso} size={28} />
        </div>

        <div className="flex-1 min-w-0">
          <p className="font-semibold text-[14px] text-foreground leading-tight">{title}</p>
          <p className="text-[12px] text-muted-foreground leading-snug mt-0.5 truncate">
            {subtitle}
          </p>
        </div>

        {statusPill}
      </div>

      {status?.kind === "all-clear" && (
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-gray-100 pt-3">
          <div className="rounded-xl bg-primary/10 px-3 py-2">
            <p className="text-[11px] font-semibold text-primary">Visa</p>
            <p className="mt-0.5 text-[12px] text-foreground">Not required</p>
          </div>
          <div className="rounded-xl bg-muted/50 px-3 py-2">
            <p className="text-[11px] font-semibold text-muted-foreground">Documents</p>
            <p className="mt-0.5 text-[12px] text-foreground">No extra docs</p>
          </div>
          <p className="col-span-2 text-[11.5px] leading-snug text-muted-foreground">
            {allClearPassportLine}. Verify official rules before travel.
          </p>
        </div>
      )}

      {/* Required-docs preview — show up to 2 mandatory items inline so the
          user sees exactly what they need without leaving the dashboard. */}
      {(status?.kind === "visa-required" || status?.kind === "docs-required") && pending.length > 0 ? (
        <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5">
          {pending
            .slice(0, 2)
            .map((doc) => (
              <div
                key={doc.name}
                className="flex items-center gap-2 text-[12px] text-foreground/80"
              >
                <FileText className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                <span className="font-medium truncate">{doc.name}</span>
              </div>
            ))}
          {pending.length > 2 && (
            <p className="text-[11.5px] text-muted-foreground pl-5">
              +{pending.length - 2} more
            </p>
          )}
        </div>
      ) : null}

      {/* Co-traveller summary — only when there are other members and some
          are missing nationality data. */}
      {hasMyNat && (members?.length ?? 0) > 1 && missingCount > 0 && (
        <div className="mt-3 pt-3 border-t border-gray-100 flex items-center gap-2 text-[11.5px] text-muted-foreground">
          <AlertCircle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
          <span className="flex-1">
            {missingCount} {missingCount === 1 ? "traveller hasn't" : "travellers haven't"} set their nationality
          </span>
          <div className="flex -space-x-1.5">
            {(members ?? [])
              .filter((m) => missingMembers.some((missing) => missing.userId === m.userId))
              .slice(0, 3)
              .map((m) => (
                <Avatar key={m.userId} className="h-5 w-5 ring-2 ring-white">
                  {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt={m.displayName} />}
                  <AvatarFallback className="bg-muted text-[9px] font-medium">
                    {getInitial(m.displayName)}
                  </AvatarFallback>
                </Avatar>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
