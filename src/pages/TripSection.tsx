import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { ArrowLeft, Loader2, MapPin } from "lucide-react";
import { DecisionsFlow } from "@/components/decisions/DecisionsFlow";
import { ItineraryTab } from "@/components/itinerary/ItineraryTab";
import { BookingsTab } from "@/components/bookings/BookingsTab";
import { ExpensesTab } from "@/components/expenses/ExpensesTab";
import { AdminTab } from "@/components/admin/AdminTab";
import { IdeasTab } from "@/components/ideas/IdeasTab";
import { useTripRealtime, type ConnectionStatus } from "@/hooks/useTripRealtime";
import { TripResultsView } from "@/components/trip-results/TripResultsView";
import type { AITripResult } from "@/components/trip-results/useResultsState";
import { isValidTripId } from "@/lib/tripId";
import { ShareInviteModal } from "@/components/ShareInviteModal";

const SECTION_TITLES: Record<string, string> = {
  plan: "AI Plan",
  decisions: "Decisions",
  itinerary: "Itinerary",
  ideas: "Ideas",
  bookings: "Bookings & Docs",
  expenses: "Expenses",
  admin: "Admin",
};

function LiveIndicator({ status }: { status: ConnectionStatus }) {
  const config = {
    connected: { color: "bg-emerald-500", pulse: true, label: "Live" },
    reconnecting: { color: "bg-amber-500", pulse: false, label: "Reconnecting…" },
    disconnected: { color: "bg-muted-foreground/50", pulse: false, label: "Offline" },
  }[status];

  return (
    <div className="flex items-center gap-1.5 ml-auto">
      <span className={`h-1.5 w-1.5 rounded-full ${config.color} ${config.pulse ? "animate-pulse" : ""}`} />
      <span className="text-[11px] text-muted-foreground">{config.label}</span>
    </div>
  );
}

export default function TripSection() {
  const { tripId, section } = useParams<{ tripId: string; section: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const tripIdValid = isValidTripId(tripId);
  const [shareInviteOpen, setShareInviteOpen] = useState(false);

  // Redirect away from URLs like /app/trips/undefined/expenses before any
  // child queries fire with the literal string "undefined" as a uuid.
  useEffect(() => {
    if (tripId !== undefined && !tripIdValid) {
      navigate("/app/trips", { replace: true });
    }
  }, [tripId, tripIdValid, navigate]);

  // Draft trips only have one canonical view (the preview at /trips/:id with
  // Regenerate / Save draft / Create trip CTAs). Sub-routes like /itinerary,
  // /ideas, /expenses are only meaningful for committed trips, so redirect
  // drafts back to the root.
  // (declared after `trip` query below — see useEffect further down)

  const { connectionStatus, newItemIds } = useTripRealtime(tripIdValid ? tripId : undefined);

  const { data: trip, isLoading: tripLoading, isError: tripError } = useQuery({
    queryKey: ["trip", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trips")
        .select("*")
        .eq("id", tripId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: tripIdValid && !!user,
    retry: false,
  });

  // Redirect draft trips to the root preview view — sub-routes are committed-only.
  useEffect(() => {
    if (trip && (trip as any).status === "draft" && tripId) {
      navigate(`/app/trips/${tripId}`, { replace: true });
    }
  }, [trip, tripId, navigate]);

  const {
    data: myMembership,
    isLoading: membershipLoading,
    isError: membershipError,
  } = useQuery({
    queryKey: ["my-trip-membership", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_members")
        .select("role, attendance_status")
        .eq("trip_id", tripId!)
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as { role: string; attendance_status: string } | null;
    },
    enabled: tripIdValid && !!user,
    retry: false,
  });

  const myRole = myMembership?.role;
  const myAttendanceStatus = myMembership?.attendance_status;

  const { data: memberCount } = useQuery({
    queryKey: ["trip-members-count", tripId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("trip_members")
        .select("id", { count: "exact", head: true })
        .eq("trip_id", tripId!);
      if (error) throw error;
      return count || 0;
    },
    enabled: tripIdValid && !!user,
  });

  // Query linked AI plan for this trip
  const { data: linkedPlan } = useQuery({
    queryKey: ["trip-ai-plan", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ai_trip_plans" as any)
        .select("id, result")
        .eq("trip_id", tripId!)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as { id: string; result: AITripResult } | null;
    },
    enabled: tripIdValid && !!user && section === "plan",
  });

  const loading = tripLoading || (tripIdValid && !!user && membershipLoading);
  const notFound = !tripLoading && !trip;
  const notMember = !!trip && !membershipLoading && (!myMembership || membershipError);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (tripError || notFound || notMember) {
    const title = notMember ? "You're not a member of this trip" : "Trip not found";
    const body = notMember
      ? "Ask the trip owner to invite you, or head back to your trips."
      : "This trip doesn't exist or has been deleted.";
    return (
      <div className="flex flex-col items-center justify-center min-h-dvh text-center p-6 space-y-4">
        <MapPin className="h-14 w-14 text-muted-foreground/50" />
        <div>
          <p className="text-lg font-semibold text-foreground">{title}</p>
          <p className="text-sm text-muted-foreground mt-1 max-w-sm">{body}</p>
        </div>
        <button
          onClick={() => navigate("/app/trips")}
          className="text-sm font-semibold text-[#0D9488] hover:underline"
        >
          Back to My Trips
        </button>
      </div>
    );
  }

  if (!trip) return null;

  if (!section || !SECTION_TITLES[section]) {
    return (
      <div className="flex flex-col items-center justify-center h-screen text-center p-4 space-y-4">
        <MapPin className="h-16 w-16 text-muted-foreground/50" />
        <p className="text-xl font-semibold">Not found</p>
        <button onClick={() => navigate("/app/trips")} className="text-primary underline text-sm">
          Back to My Trips
        </button>
      </div>
    );
  }

  // Plan section renders full-screen TripResultsView
  if (section === "plan" && linkedPlan) {
    return (
      <div className="flex flex-col min-h-dvh animate-slide-in bg-background">
        <TripResultsView
          tripId={trip.id}
          planId={linkedPlan.id}
          result={linkedPlan.result}
          onClose={() => navigate(`/app/trips/${tripId}`)}
          onRegenerate={() => {
            const dest = linkedPlan.result.destinations[0]?.name ?? "";
            const qs = dest ? `?initialDestination=${encodeURIComponent(dest)}` : "";
            navigate(`/app/trips/new${qs}`);
          }}
          onDashboard={() => navigate(`/app/trips/${tripId}?view=dashboard`)}
          onShare={() => setShareInviteOpen(true)}
        />
        <ShareInviteModal
          tripId={trip.id}
          tripName={(trip as any).trip_name || trip.name}
          open={shareInviteOpen}
          onOpenChange={setShareInviteOpen}
          isAdmin={myRole === "owner" || myRole === "admin"}
          trip={trip}
        />
      </div>
    );
  }

  const renderContent = () => {
    switch (section) {
      case "decisions":
        return (
          <DecisionsFlow
            tripId={trip.id}
            myRole={myRole}
            isActive={trip.vibe_board_active ?? false}
            isLocked={trip.vibe_board_locked ?? false}
            memberCount={memberCount ?? 0}
            routeLocked={trip.route_locked ?? false}
            myAttendanceStatus={myAttendanceStatus}
          />
        );
      case "itinerary":
        return <ItineraryTab tripId={tripId!} tripStartDate={trip.tentative_start_date} myRole={myRole} newItemIds={newItemIds} />;
      case "ideas":
        return <IdeasTab tripId={tripId!} myRole={myRole} />;
      case "bookings":
        return <BookingsTab tripId={tripId!} myRole={myRole} newItemIds={newItemIds} />;
      case "expenses":
        return <ExpensesTab tripId={tripId!} myRole={myRole} newItemIds={newItemIds} />;
      case "admin":
        return <AdminTab tripId={tripId!} myRole={myRole} tripName={(trip as any).trip_name || trip.name} />;
      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col min-h-dvh animate-slide-in bg-background">
      {/* Mobile section header - hidden on desktop where the root DesktopHeader is visible */}
      {/* Runs up behind the iPhone clock; white, like the status bar there
          (src/lib/statusBar.ts). */}
      <header
        className="sticky top-0 z-40 border-b border-border/70 bg-card px-4 pb-3 md:hidden"
        style={{ paddingTop: "calc(var(--safe-top) + 8px)" }}
      >
        <div className="flex items-center gap-1">
          <button
            onClick={() => navigate(`/app/trips/${tripId}`)}
            className="-ml-1 flex items-center gap-1 rounded-full py-1 pl-1 pr-2 text-muted-foreground transition-colors hover:text-foreground active:bg-muted"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            <span className="text-sm truncate max-w-[160px]">Trip Dashboard</span>
          </button>
          <LiveIndicator status={connectionStatus} />
        </div>
        <h1 className="mt-0.5 text-[22px] font-semibold leading-tight tracking-tight text-foreground">{SECTION_TITLES[section]}</h1>
      </header>

      {/* Desktop: breadcrumb row */}
      <div className="hidden md:flex items-center gap-2 px-8 pt-4 pb-2 max-w-[900px] mx-auto w-full">
        <button
          onClick={() => navigate(`/app/trips/${tripId}`)}
          className="flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors text-sm"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="truncate max-w-[200px]">{trip.name}</span>
        </button>
        <span className="text-muted-foreground/40">/</span>
        <span className="text-sm font-semibold text-foreground">{SECTION_TITLES[section]}</span>
        <LiveIndicator status={connectionStatus} />
      </div>

      <div className="flex-1 px-4 py-4 md:px-8 md:max-w-[900px] md:mx-auto md:w-full">{renderContent()}</div>
    </div>
  );
}
