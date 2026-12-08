import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, RefreshCw, Package, MapPin, CalendarDays, CreditCard, ChevronDown, Share2, Hotel, Sparkles, Plane, Bell, Bed, Wallet, PenLine, Users, LayoutDashboard, Map as MapIcon, Building2, Lock as LockIcon, TrainFront, Car, Ship, Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { DestinationSection } from "./DestinationSection";
import { DaySection } from "./DaySection";
import { TransportCard } from "./TransportCard";
import { InterLegTransitCard } from "./InterLegTransitCard";
import { AccommodationCard } from "./AccommodationCard";
import { StayMiniCard } from "./StayMiniCard";
import { getCategoryColor } from "./categoryColors";
import { buildActivityCostFormatter } from "./formatActivityCost";
import { AlternativesSheet } from "./AlternativesSheet";
import { ResultsMap } from "./ResultsMap";
import { ResultsTimeline, buildTimelineNodes } from "./ResultsTimeline";
import { TripDiscussion } from "./TripDiscussion";
import { CostBottomPanel } from "./CostBottomPanel";
import { EditTripSheet } from "./EditTripSheet";
import { GroupActivityPanel } from "./GroupActivityPanel";
import { useResultsState } from "./useResultsState";
import type { AITripResult, AIDay, AIActivity } from "./useResultsState";
import { computeTripBudget } from "@/lib/budgetCalc";
// ConciergeButton intentionally not imported — floating "What to do?" pill removed.
import { ConciergePanel } from "@/components/concierge/ConciergePanel";
import { CONCIERGE_ENABLED } from "@/lib/featureFlags";
import { useStreamReveal } from "@/hooks/useStreamReveal";
import { StreamRevealIndicator } from "./StreamRevealIndicator";
import { StreamingStatusPill, StreamingProgressBar, StreamingProgressLadder } from "./StreamingStatusPill";
import { useDayCompleteToasts } from "./useDayCompleteToasts";
import { DayCardReveal } from "./DayCardReveal";
import { MapSlidePanel, type MapState } from "./MapSlidePanel";
import { EntryRequirementsPreview } from "./EntryRequirementsPreview";
import { PackingCard } from "./PackingCard";
import { TripIdeasStrip } from "@/components/ideas/TripIdeasStrip";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchEurRates } from "@/lib/fetchCrossRates";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";

interface Props {
  tripId: string;
  planId?: string | null;
  result: AITripResult;
  onClose: () => void;
  onRegenerate: (prompt?: string) => void;
  onAdjust?: () => void;
  standalone?: boolean;
  onCreateTrip?: () => void;
  onSaveDraft?: () => void;
  onShare?: () => void;
  creatingTrip?: boolean;
  /** Labels for the standalone action pill, e.g. a template's "Personalize"
   *  and "Use this trip". A button with no handler is not shown. */
  regenerateLabel?: string;
  createLabel?: string;
  onDashboard?: () => void;
  revealMode?: boolean;
  onRevealComplete?: () => void;
  /** When true, the result is mid-stream and incomplete. Day cards listed in
   *  `streamingDayNumbers` render as skeleton placeholders; the budget panel,
   *  trip summary, packing, and overview sections only render once their
   *  source data is present. The "Create trip" CTA stays disabled until
   *  streaming completes (caller passes streaming=false to release it). */
  streaming?: boolean;
  /** Set of day_number values that haven't streamed yet — render those days
   *  as skeleton placeholders. Empty set / undefined means all days populated. */
  streamingDayNumbers?: Set<number>;
  /** Status text for the small loading pill shown at the top of the results
   *  surface while streaming (e.g. "Composing your day-by-day itinerary…").
   *  Hidden once streaming=false. */
  streamingMessage?: string;
  /** Destination-specific micro-copy rotated through during the longest
   *  pipeline stage (ranking_days). Optional — older edge function deploys
   *  may not emit this. */
  streamingStatusMessages?: string[];
  /** Latest pipeline milestone from stage_progress. Drives the pill's user
   *  text for non-ranking stages plus the progress bar width. Optional. */
  streamingStage?: { stage: string; user_text: string; percent_complete: number } | null;
  /** day_numbers that finished ranking. Triggers a "Day N ready" toast and
   *  card fade-in animation. Optional. */
  streamingCompletedDays?: number[];
  /** "calendar" (default) or "generic" — generic mode hides real dates and
   *  the date range, used for date-agnostic template previews. */
  dateMode?: "calendar" | "generic";
  /** When true, hide editing affordances inside day cards (edit, add,
   *  remove, comments). The hero edit/regenerate controls are also hidden. */
  readOnly?: boolean;
  /** When provided, mutating affordances stay visible (with normal styling)
   *  but route every click to this callback instead of running the real
   *  mutation. Used by the anonymous trip view to surface the full UI but
   *  funnel any edit attempt into the signup modal. Takes precedence over
   *  `readOnly` for visibility — buttons render — but mutation handlers are
   *  still suppressed. */
  authGate?: () => void;
}

export function TripResultsView({ tripId, planId, result, onClose, onRegenerate, onAdjust, standalone, onCreateTrip, onSaveDraft, onShare, creatingTrip, regenerateLabel, createLabel, onDashboard, revealMode, onRevealComplete, streaming, streamingDayNumbers, streamingMessage, streamingStatusMessages, streamingStage, streamingCompletedDays, dateMode = "calendar", readOnly = false, authGate }: Props) {
  // When authGate is set, render mutating affordances (so anon users see what's
  // possible) but never actually execute the mutation client-side. Treat
  // authGate as "interactive but intercepted": readOnly stops applying to
  // visibility, but every mutation handler short-circuits to authGate().
  const gated = !!authGate;
  const effectiveReadOnly = readOnly && !gated;
  const reveal = useStreamReveal(result, !!revealMode);

  // Fire "Day N ready ✓" toasts as each day_complete event arrives. Hook is
  // a no-op when streaming isn't happening or no events arrive.
  useDayCompleteToasts(streaming ? (streamingCompletedDays ?? []) : []);

  // Notify parent when reveal completes
  useEffect(() => {
    if (revealMode && !reveal.isRevealing) {
      onRevealComplete?.();
    }
  }, [revealMode, reveal.isRevealing, onRevealComplete]);

  // Helper: returns inline style with animation-delay for a reveal key
  const revealStyle = useCallback(
    (key: string): React.CSSProperties => {
      if (!revealMode) return {};
      const delay = reveal.getDelay(key);
      if (delay === undefined) return {};
      return { animationDelay: `${delay}ms` };
    },
    [revealMode, reveal.getDelay]
  );

  // Helper: returns the reveal-item class when in reveal mode
  const rc = revealMode ? "reveal-item" : "";

  const handleShare = useCallback(async () => {
    const url = window.location.href;
    const title = "Trip plan";
    // Prefer native share sheet on mobile (works in PWAs/Safari/Chrome on iOS+Android)
    if (typeof navigator !== "undefined" && typeof (navigator as any).share === "function") {
      try {
        await (navigator as any).share({ title, url });
        return;
      } catch (err: any) {
        // User cancelled — don't fall through to a "copied" toast
        if (err?.name === "AbortError") return;
      }
    }
    // Async clipboard API (requires secure context)
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        toast.success("Plan link copied!");
        return;
      }
    } catch {
      /* fall through to legacy */
    }
    // Legacy fallback
    try {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      toast.success("Plan link copied!");
    } catch {
      toast.error("Failed to copy link");
    }
  }, []);

  const state = useResultsState(tripId);
  // Optimistic per-leg hotel swap overrides; keyed by destination_index.
  // Persisted to ai_trip_plans.result on selection.
  const [hotelOverrides, setHotelOverrides] = useState<Record<number, any>>({});
  const qcSwap = useQueryClient();
  const handleSwapHotel = useCallback(
    async (destinationIndex: number, newHotel: any) => {
      // Strip alternatives from the picked hotel before storing — keep the
      // existing leg's alternatives pool for future swaps. We re-attach them
      // at render time below.
      const { alternatives: _altsDrop, ...hotelClean } = newHotel || {};
      setHotelOverrides((prev) => ({ ...prev, [destinationIndex]: hotelClean }));
      if (!planId) {
        toast.success("Hotel swapped");
        return;
      }
      try {
        // Read current row, mutate the destination's accommodation, write back.
        const { data: row, error: readErr } = await (supabase
          .from("ai_trip_plans") as any)
          .select("result")
          .eq("id", planId)
          .maybeSingle();
        if (readErr || !row?.result) throw readErr || new Error("Plan not found");
        const next = JSON.parse(JSON.stringify(row.result));
        const dest = next?.destinations?.[destinationIndex];
        if (dest) {
          const existingAlts = Array.isArray(dest.accommodation?.alternatives)
            ? dest.accommodation.alternatives
            : [];
          dest.accommodation = { ...hotelClean, alternatives: existingAlts };
        }
        const { error: updErr } = await (supabase
          .from("ai_trip_plans") as any)
          .update({ result: next })
          .eq("id", planId);
        if (updErr) throw updErr;
        await qcSwap.invalidateQueries({ queryKey: ["trip-draft-plan", tripId] });
        toast.success("Hotel swapped");
      } catch (err: any) {
        toast.error(err?.message || "Failed to save hotel swap");
      }
    },
    [planId, qcSwap, tripId],
  );
  const [packingOpen, setPackingOpen] = useState(false);
  const [costOpen, setCostOpen] = useState(false);
  // "Only calculate itinerary" toggle. OFF (default) = headline includes the
  // backend-computed daily_living_additive_eur on top of trip_total_estimate.
  // Session-only — intentionally NOT persisted across reloads. When the trip
  // has no additive (legacy plans, or no Haiku baselines on any leg), the
  // toggle is hidden and this state is irrelevant.
  const [itineraryOnly, setItineraryOnly] = useState(false);
  const [dailyLivingInfoOpen, setDailyLivingInfoOpen] = useState(false);
  const [editTripOpen, setEditTripOpen] = useState(false);
  const [mapState, setMapState] = useState<MapState>(() => {
    if (typeof window === "undefined") return "closed";
    const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
    if (!isDesktop) return "closed";
    // Persist user's "closed" choice across the session; always default to open on a fresh session.
    try {
      if (sessionStorage.getItem("tripMap.closed") === "1") return "closed";
    } catch {}
    return "partial";
  });
  const setMapStatePersisted = useCallback((s: MapState) => {
    setMapState(s);
    try {
      const isDesktop = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
      if (isDesktop) {
        if (s === "closed") sessionStorage.setItem("tripMap.closed", "1");
        else sessionStorage.removeItem("tripMap.closed");
      }
    } catch {}
  }, []);
  const [mapActiveDayIndex, setMapActiveDayIndex] = useState(-1);

  const openDayMap = (dayIndex: number) => {
    setMapActiveDayIndex(dayIndex);
    setMapStatePersisted(typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches ? "partial" : "full");
  };
  const [groupActivityOpen, setGroupActivityOpen] = useState(false);
  const [conciergeOpen, setConciergeOpen] = useState(false);
  type CoordsMap = Map<string, { lat: number; lng: number }>;
  const scrollToSection = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const SCROLL_TOP_GAP = 24;
    const marked = document.querySelector<HTMLElement>("[data-results-scroll-root='true']");
    const useInner = marked && marked.scrollHeight > marked.clientHeight + 1;
    const elementRect = el.getBoundingClientRect();
    if (useInner && marked) {
      const rootRect = marked.getBoundingClientRect();
      const targetTop = Math.max(0, marked.scrollTop + (elementRect.top - rootRect.top) - SCROLL_TOP_GAP);
      marked.scrollTo({ top: targetTop, behavior: "smooth" });
    } else {
      const targetTop = Math.max(0, window.scrollY + elementRect.top - SCROLL_TOP_GAP);
      window.scrollTo({ top: targetTop, behavior: "smooth" });
    }
  }, []);

  const refinedCoords = useRef<CoordsMap>(new (Map as any)()).current as CoordsMap;
  const [coordsVersion, setCoordsVersion] = useState(0);

  const handleCoordsRefined = useCallback((dayDate: string, activityIndex: number, lat: number, lng: number) => {
    const key = `${dayDate}-${activityIndex}`;
    if (!refinedCoords.has(key)) {
      refinedCoords.set(key, { lat, lng });
      setCoordsVersion((v) => v + 1);
    }
  }, [refinedCoords]);

  const allDays = useMemo(() => {
    const days: AIDay[] = [];
    let dayNum = 1;
    for (const dest of result.destinations) {
      for (const day of dest.days) {
        days.push({ ...day, day_number: dayNum++ });
      }
    }
    return days;
  }, [result]);

  const totalActivities = useMemo(
    () => allDays.reduce((sum, d) => sum + d.activities.length, 0),
    [allDays]
  );

  // removed: remainingCount / addedCount no longer needed

  // Frontend rollup. Used for:
  //   - The per-category breakdown bar (Accommodation / Food / Culture / etc.).
  //     The backend doesn't ship a category split, so we re-derive it here
  //     from each activity's estimated_cost_per_person + each leg's
  //     accommodation × nights.
  //   - The headline total ONLY when result.trip_total_estimate is absent
  //     (legacy plans cached before the persistence fix).
  // For PR-265+ plans, the headline comes from result.trip_total_estimate
  // directly (see budgetDisplay below). budget_tier gates the accommodation
  // fallback when Places returns no hotel pricing — otherwise a luxury trip
  // would default to mid-range.
  const costBreakdown = useMemo(
    () => computeTripBudget(result, result.budget_tier),
    [result],
  );

  const dateRange = useMemo(() => {
    if (result.destinations.length === 0) return "";
    const first = result.destinations[0].start_date;
    const last = result.destinations[result.destinations.length - 1].end_date;
    try {
      return `${format(parseISO(first), "MMM d")} – ${format(parseISO(last), "MMM d")}`;
    } catch {
      return `${first} – ${last}`;
    }
  }, [result]);

  // Real-destination legs only (skip transit pseudo-legs) for header/badges.
  const realDestinations = useMemo(
    () => result.destinations.filter((d) => d.kind !== "transit"),
    [result],
  );

  const uniqueCities = useMemo(() => {
    const names = new Set(realDestinations.map((d) => d.name?.trim().toLowerCase()).filter(Boolean));
    return names.size;
  }, [realDestinations]);

  const totalHotels = useMemo(() => {
    return realDestinations.filter((d) => d.accommodation).length;
  }, [realDestinations]);

  const isMultiDestination = useMemo(() => uniqueCities >= 2, [uniqueCities]);

  // Warn once if backend never marks any activity as a Junto Pick.
  useEffect(() => {
    const hasField = result.destinations.some((d) =>
      d.days.some((day) => day.activities.some((a) => typeof (a as any).is_junto_pick === "boolean"))
    );
    const hasAnyPick = result.destinations.some((d) =>
      d.days.some((day) => day.activities.some((a) => (a as any).is_junto_pick === true))
    );
    if (!hasField) {
      console.warn("[TripResultsView] expected junto_pick field not found in activity data");
    } else if (!hasAnyPick) {
      console.info("[TripResultsView] is_junto_pick present but no activity marked true for this trip");
    }
  }, [result]);

  const currency = result.currency || "USD";

  // ---- Budget currency conversion ----
  // Display the trip budget in the user's profile.default_currency primary,
  // with the destination currency as a smaller subtitle. Uses the same
  // EUR-based rate fetch that powers expense settlement.
  const { profile } = useAuth();
  const userCurrency = (profile?.default_currency || "EUR").toUpperCase();
  const destCurrency = currency.toUpperCase();
  const conversionEnabled = userCurrency !== destCurrency;

  // EUR rates are needed for two things: (1) converting trip-currency totals
  // into the user's preferred display currency, and (2) converting the
  // backend's daily_living_additive_eur into the trip's local currency before
  // we add it to the trip_total_estimate. Enable whenever either is true.
  const hasDailyLivingAdditive =
    typeof result.daily_living_additive_eur === "number" && result.daily_living_additive_eur > 0;
  const { data: eurRates } = useQuery({
    queryKey: ["budget-eur-rates"],
    queryFn: fetchEurRates,
    enabled: conversionEnabled || hasDailyLivingAdditive,
    staleTime: 1000 * 60 * 60,
  });

  // Convert an amount in destCurrency → userCurrency via EUR.
  // Returns null if rates unavailable so callers can fall back gracefully.
  const convertToUserCurrency = useCallback(
    (amount: number): number | null => {
      if (!conversionEnabled) return amount;
      if (!eurRates) return null;
      const eurToDest = eurRates[destCurrency];
      const eurToUser = eurRates[userCurrency];
      if (!eurToDest || eurToDest <= 0 || !eurToUser || eurToUser <= 0) return null;
      const amountInEur = amount / eurToDest;
      return amountInEur * eurToUser;
    },
    [conversionEnabled, eurRates, destCurrency, userCurrency],
  );

  // Format a numeric amount with a localized currency symbol.
  const formatBudget = useCallback(
    (amount: number, code: string): string => {
      try {
        return new Intl.NumberFormat(undefined, {
          style: "currency",
          currency: code,
          maximumFractionDigits: 0,
        }).format(Math.round(amount));
      } catch {
        return `${code} ${Math.round(amount).toLocaleString()}`;
      }
    },
    [],
  );

  // Per-activity cost formatter — same conversion path as the budget bar so
  // the day cards and bottom bar agree on currency.
  const activityCostFormatter = useMemo(
    () => buildActivityCostFormatter({
      destCurrency,
      userCurrency,
      convertToUserCurrency,
      formatBudget,
    }),
    [destCurrency, userCurrency, convertToUserCurrency, formatBudget],
  );


  const hasPacking = (result.packing_suggestions?.length || 0) > 0;

  const hasEntry = !streaming && !!result.destination_country_iso;

  const timelineNodes = useMemo(
    () => buildTimelineNodes(result.destinations, allDays, hasPacking, hasEntry),
    [result.destinations, allDays, hasPacking, hasEntry]
  );

  const mapOpen = mapState !== "closed";
  // Phones: always scroll inside the view, never the document. iOS 26 blurs
  // whatever scrolls up under the iPhone clock; a still document has nothing
  // there to blur (same reason as AppLayout's phone shell).
  const isPhone = useIsMobile();
  const pinned = mapOpen || isPhone;

  // When the map panel is open, the layout becomes a constrained split-view
  // and the itinerary column gets its own internal scroll (so the map stays
  // fixed at the side). On phones it always scrolls inside (see `pinned`).
  // Otherwise the document itself is the scroller — this lets full-page
  // screenshot tools and browser features (find-in-page, middle-click
  // autoscroll) work normally.
  //
  // Because the view portals into <body> alongside the underlying app shell
  // (sidebar, header, etc.), we hide the rest of <body>'s children while
  // mounted so the results view sits at the top of the document instead of
  // being pushed down by the app underneath.
  useEffect(() => {
    const portalRoot = document.getElementById("trip-results-portal-root");
    const siblings = Array.from(document.body.children).filter(
      (el) => el !== portalRoot && el.tagName !== "SCRIPT"
    ) as HTMLElement[];
    const prev = siblings.map((el) => el.style.display);
    siblings.forEach((el) => {
      el.style.display = "none";
    });
    const prevBodyOverflow = document.body.style.overflow;
    if (pinned) document.body.style.overflow = "hidden";
    return () => {
      siblings.forEach((el, i) => {
        el.style.display = prev[i];
      });
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [pinned]);

  return createPortal(
    <div
      id="trip-results-portal-root"
      className={cn(
        "z-[9999] bg-background flex",
        pinned ? "fixed inset-0" : "absolute top-0 left-0 right-0 min-h-screen w-full"
      )}
    >
      {/* Itinerary scroll area */}
      <div
        className={cn(
          "min-w-0 flex-1",
          pinned ? "overflow-y-auto overscroll-y-contain h-full" : ""
        )}
        data-results-scroll-root="true"
      >
      {/* Timeline (desktop only) */}
      <ResultsTimeline nodes={timelineNodes} compact={mapState === "partial"} />

      {/* Hero destination image with floating glass-morphic controls.
          The redundant sticky top bar (title + dates) was removed — title and
          dates already live in the block below the hero. */}
      <div
        className="relative w-full overflow-hidden h-[36vh] min-h-[260px] lg:h-[42vh]"
        style={revealStyle("hero")}
        data-results-header="true"
        data-results-hero="true"
      >
        {result.destination_image_url ? (
          <img
            src={result.destination_image_url}
            alt={`${result.destinations[0]?.name ?? result.trip_title} cover`}
            className="absolute inset-0 w-full h-full object-cover animate-fade-in"
            loading="eager"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-muted/60 to-muted/20" />
        )}

        {/* Top fade so the glass controls always read against the photo */}
        <div
          className="absolute inset-x-0 top-0 h-24 pointer-events-none"
          style={{
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0.10) 60%, transparent 100%)",
          }}
        />

        {/* Bottom fade into the page background for a smooth transition */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "linear-gradient(to top, hsl(var(--background)) 0%, hsl(var(--background) / 0.85) 12%, hsl(var(--background) / 0.55) 28%, hsl(var(--background) / 0.2) 50%, transparent 75%)",
          }}
        />

        {/* Floating glass controls — back (left) + map / dashboard / edit (right).
            `fixed` so the controls stay reachable while users scroll through the
            itinerary; the glass background + backdrop-blur keeps them legible
            over any content underneath. */}
        <div
          className={cn(
            "fixed top-0 z-40 flex items-center justify-between px-4 pointer-events-none",
            mapState === "partial" ? "left-0 right-[440px] max-lg:right-0" : "inset-x-0"
          )}
          style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)" }}
        >
          <button
            onClick={onClose}
            aria-label="Back"
            className="pointer-events-auto h-9 w-9 inline-flex items-center justify-center rounded-full text-white transition-transform active:opacity-80 hover:bg-black/40"
            style={{
              background: "rgba(0,0,0,0.3)",
              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
              border: "1px solid rgba(255,255,255,0.2)",
            }}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              onClick={() => {
                if (mapState !== "closed") {
                  setMapStatePersisted("closed");
                  return;
                }
                const isDesktop = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
                setMapStatePersisted(isDesktop ? "partial" : "full");
              }}
              aria-label={mapState === "closed" ? "Show map" : "Hide map"}
              className="h-9 w-9 inline-flex items-center justify-center rounded-full text-white transition-transform active:opacity-80 hover:bg-black/40"
              style={{
                background: mapState !== "closed" ? "rgba(13,148,136,0.6)" : "rgba(0,0,0,0.3)",
                backdropFilter: "blur(8px)",
                WebkitBackdropFilter: "blur(8px)",
                border: "1px solid rgba(255,255,255,0.2)",
              }}
            >
              <MapIcon className="h-4 w-4" />
            </button>
            {onDashboard && (
              <button
                onClick={onDashboard}
                aria-label="Trip overview"
                className="h-9 w-9 inline-flex items-center justify-center rounded-full text-white transition-transform active:opacity-80 hover:bg-black/40"
                style={{
                  background: "rgba(0,0,0,0.3)",
                  backdropFilter: "blur(8px)",
                  WebkitBackdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,0.2)",
                }}
              >
                <LayoutDashboard className="h-4 w-4" />
              </button>
            )}
            {onShare && (
              <button
                onClick={onShare}
                aria-label="Share trip"
                className="h-9 inline-flex items-center gap-1.5 rounded-full px-3 text-white transition-transform active:opacity-80 hover:bg-black/40"
                style={{
                  background: "rgba(0,0,0,0.3)",
                  backdropFilter: "blur(8px)",
                  WebkitBackdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,0.2)",
                }}
              >
                <Share2 className="h-4 w-4" />
                <span className="text-xs font-semibold">Share</span>
              </button>
            )}
            {!effectiveReadOnly && (
              <button
                onClick={() => (gated ? authGate!() : setEditTripOpen(true))}
                aria-label="Edit trip"
                className="h-9 w-9 inline-flex items-center justify-center rounded-full text-white transition-transform active:opacity-80 hover:bg-black/40"
                style={{
                  background: "rgba(0,0,0,0.3)",
                  backdropFilter: "blur(8px)",
                  WebkitBackdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,0.2)",
                }}
              >
                <PenLine className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Title block — below hero, standard body color for max legibility.
          Wrapped in the same max-w-[700px] container as the body so the
          headline aligns with the content (and clears the desktop timeline). */}
      <div
        className={cn(
          "max-w-[700px] mx-auto",
          mapState === "partial" ? "lg:pl-9" : "lg:pl-[60px]"
        )}
      >
        <div
          className={cn("px-4 pt-4 pb-2", rc)}
          style={revealStyle("hero")}
        >
          {/* During streaming we suppress the eyebrow ("Your trip") and the
              skeleton title — the sticky status pill below already
              communicates progress, and `result.trip_title` is populated from
              the moment trip_meta arrives, so we can show the real headline
              immediately and avoid two competing "we're working" indicators. */}
          {!streaming && (
            <p className="text-xs font-semibold uppercase tracking-widest text-primary mb-1">
              Your trip
            </p>
          )}
          <h1 className="text-2xl lg:text-3xl font-bold text-foreground leading-tight">
            {result.trip_title}
          </h1>
          {realDestinations.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {realDestinations.map((d) => d.name).join(" • ")}
                </span>
              </span>
              {dateMode !== "generic" && dateRange && (
                <span className="font-mono text-xs">{dateRange}</span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className={cn(
        "max-w-[700px] mx-auto flex flex-col",
        mapState === "partial" ? "lg:pl-9" : "lg:pl-[60px]"
      )}>
        {/* Streaming reveal indicator */}
        {revealMode && (
          <StreamRevealIndicator
            message={reveal.currentMessage}
            progress={reveal.progress}
            isRevealing={reveal.isRevealing}
          />
        )}

        {/* Live-streaming status pill — only while generation is mid-flight.
            Disappears the instant `streaming` flips false (trip_complete fires
            in StandaloneTripBuilder), so the transition to the final state is
            just one element disappearing — no other layout change. */}
        {streaming && (
          <div
            className="sticky z-30 py-3 space-y-3 animate-fade-in"
            style={{ top: "env(safe-area-inset-top, 0px)" }}
          >
            <div className="px-4">
              <StreamingStatusPill
                stage={streamingStage ?? null}
                statusMessages={streamingStatusMessages ?? []}
                fallback={streamingMessage || "Crafting your trip"}
                destinations={realDestinations.map((d) => d.name).filter(Boolean)}
              />
            </div>
            {/* Day ladder spans the full width of the itinerary column
                (not the viewport) so it never overflows the left pane when
                the map is open in partial/full mode. */}
            <div className="w-full overflow-x-hidden">
              <StreamingProgressLadder
                totalDays={allDays.length}
                completedDays={streamingCompletedDays ?? []}
              />
            </div>
            <div className="px-4">
              <StreamingProgressBar percent={streamingStage?.percent_complete ?? null} />
            </div>
          </div>
        )}

        {/* Stat pills */}
        <div className={cn("px-4 pt-4 pb-2", rc)} style={revealStyle("stats")}>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0D9488]/15 border border-[#0D9488]/25 text-xs text-[#0D9488] font-mono">
              <CalendarDays className="h-3 w-3" /> {allDays.length} days
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0D9488]/15 border border-[#0D9488]/25 text-xs text-[#0D9488] font-mono">
              <MapPin className="h-3 w-3" /> {uniqueCities} {uniqueCities === 1 ? "city" : "cities"}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0D9488]/15 border border-[#0D9488]/25 text-xs text-[#0D9488] font-mono">
              <Sparkles className="h-3 w-3" /> {totalActivities} experiences
            </span>
            {totalHotels > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0D9488]/15 border border-[#0D9488]/25 text-xs text-[#0D9488] font-mono">
                <Hotel className="h-3 w-3" /> {totalHotels} {totalHotels === 1 ? "hotel" : "hotels"}
              </span>
            )}
          </div>
          {/* Prominent map CTA on mobile (hidden when map is open or on desktop) */}
          {mapState === "closed" && (
            <button
              type="button"
              onClick={() => setMapStatePersisted("full")}
              className="lg:hidden mt-3 w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl bg-[#0D9488] text-white font-semibold text-sm shadow-md active:opacity-90 transition-opacity"
            >
              <MapIcon className="h-4 w-4" />
              View trip on map
            </button>
          )}
        </div>

        {/* Trip summary — only render once we actually have one. During
            streaming this stays hidden; trip_summary arrives in trip_complete
            so it appears in the same render that flips streaming -> false. */}
        {result.trip_summary ? (
          <div className={cn("px-4 pt-2 pb-4", rc)} style={revealStyle("summary")}>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {result.trip_summary}
            </p>
          </div>
        ) : streaming ? (
          // Lightweight placeholder so the divider doesn't crash into the
          // stat pills. Same vertical footprint as a 2-line summary.
          <div className="px-4 pt-2 pb-4 space-y-1.5">
            <div className="h-3 w-full rounded bg-muted animate-pulse" />
            <div className="h-3 w-4/5 rounded bg-muted animate-pulse" />
          </div>
        ) : null}

        {/* Divider */}
        <div className="mx-4 border-t border-border" />

        {/* ===== OVERALL SUMMARY SECTIONS =====
            Hidden while streaming — flights/stays/budget rely on the full
            assembled trip. Day cards and the hero/stats above remain visible
            so users see progress without flashes. */}
        {/* All stays overview — multi-destination only. Visible during streaming
            too so users see the leg progression as it arrives. */}
        {isMultiDestination && result.destinations.some(d => d.accommodation || (d.kind ?? "destination") === "destination") && (
          <div id="section-stays-overview" className={cn("mb-4", rc)} style={revealStyle("overview-stays")}>
            <h3 className="px-4 text-lg font-semibold text-foreground mb-3 flex items-center gap-2">
              <Bed className="h-5 w-5 text-primary" /> Where you'll stay
            </h3>
            <div className="flex items-stretch gap-2 overflow-x-auto px-4 pb-2 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(() => {
                const realDests = result.destinations.filter(d => (d.kind ?? "destination") === "destination" && d.accommodation);
                const nodes: JSX.Element[] = [];
                realDests.forEach((dest, i) => {
                  const destDays = allDays.filter(d => d.date >= dest.start_date && d.date <= dest.end_date);
                  const nightCount = destDays.length;
                  const firstDay = destDays[0]?.day_number || 1;
                  const lastDay = destDays[destDays.length - 1]?.day_number || firstDay;
                  const dayLabel = firstDay === lastDay ? `Day ${firstDay}` : `Days ${firstDay}–${lastDay}`;
                  const acc = dest.accommodation as any;
                  const photos = (acc?.photos as string[] | undefined) || [];
                  const altPhotos: string[] = Array.isArray(acc?.alternatives)
                    ? acc.alternatives.flatMap((a: any) => Array.isArray(a?.photos) ? a.photos : [])
                    : [];
                  const activityPhotos: string[] = destDays.flatMap(d =>
                    (d.activities || []).flatMap((a: any) => Array.isArray(a?.photos) ? a.photos : [])
                  );
                  const hero = photos[0] || altPhotos[0] || activityPhotos[0] || null;

                  nodes.push(
                    <StayMiniCard
                      key={`dest-${i}`}
                      name={dest.name}
                      hotelName={(acc?.title || acc?.name) as string | undefined}
                      fallbackHero={hero}
                      dayLabel={dayLabel}
                      nightCount={nightCount}
                      onClick={() => scrollToSection(`section-dest-${dest.name}`)}
                    />
                  );

                  if (i < realDests.length - 1) {
                    const fullIdx = result.destinations.indexOf(dest);
                    const after = result.destinations.slice(fullIdx + 1);
                    const transit = after.find(d => d.kind === "transit");
                    const nextRealDest = after.find(d => (d.kind ?? "destination") === "destination");
                    const useTransit = transit && (!nextRealDest || after.indexOf(transit) < after.indexOf(nextRealDest));
                    const mode = useTransit ? transit?.transit?.transit_type : undefined;
                    const dur = useTransit ? transit?.transit?.estimated_duration_hours : undefined;
                    const Icon =
                      mode === "train" ? TrainFront :
                      mode === "drive" ? Car :
                      mode === "ferry" ? Ship :
                      Plane;
                    const label = mode === "train" ? "Train" : mode === "drive" ? "Drive" : mode === "ferry" ? "Ferry" : mode === "mixed" ? "Travel" : "Flight";

                    nodes.push(
                      <div key={`transit-${i}`} className="shrink-0 flex flex-col items-center justify-center px-1 self-center">
                        <div className="w-10 h-10 rounded-full bg-primary/10 border border-primary/30 flex items-center justify-center text-primary shadow-sm">
                          <Icon className="h-4 w-4" />
                        </div>
                        <span className="mt-1 text-[10px] font-medium text-muted-foreground tabular-nums whitespace-nowrap">
                          {label}{dur ? ` · ~${dur}h` : ""}
                        </span>
                      </div>
                    );
                  }
                });
                return nodes;
              })()}
            </div>
          </div>
        )}

        {!streaming && (<>
        {/* Trip budget — fintech-style card */}
        <div id="section-budget" className={cn("mx-4 mb-6", rc)} style={revealStyle("overview-budget")}>
          {(() => {
            // ---- Source-of-truth selection ----
            // Backend ships trip_total_estimate (sum-of-parts in trip
            // currency) + daily_living_additive_eur (EUR additive for
            // unscheduled meals + transit + tips/buffer). Headline default
            // is the sum; toggle hides the additive. Legacy plans without
            // trip_total_estimate use the local computeTripBudget rollup
            // and the toggle is hidden — there's no additive to remove.
            const backendTripTotal =
              typeof result.trip_total_estimate === "number" && result.trip_total_estimate > 0
                ? result.trip_total_estimate
                : null;
            const additiveEur = typeof result.daily_living_additive_eur === "number"
              ? Math.max(0, result.daily_living_additive_eur)
              : 0;

            // Convert the EUR additive into the trip's local currency so we
            // can add it to backendTripTotal cleanly. Same eurRates the
            // user-currency conversion already uses; null when rates haven't
            // arrived yet (we degrade to itinerary-only in that case).
            const additiveInTripCcy: number | null = (() => {
              if (additiveEur <= 0) return 0;
              if (destCurrency === "EUR") return additiveEur;
              if (!eurRates) return null;
              const rate = eurRates[destCurrency];
              if (!rate || rate <= 0) return null;
              return additiveEur * rate;
            })();

            const canShowAdditive =
              backendTripTotal !== null && additiveEur > 0 && additiveInTripCcy !== null;
            const showAdditiveLine = canShowAdditive && !itineraryOnly;

            // Headline total in trip currency.
            const totalInTripCcy = backendTripTotal !== null
              ? backendTripTotal + (showAdditiveLine ? (additiveInTripCcy ?? 0) : 0)
              : costBreakdown.total;
            const totalDays = costBreakdown.days || 1;
            const dailyAvgInTripCcy = backendTripTotal !== null
              ? Math.round(totalInTripCcy / totalDays)
              : costBreakdown.dailyAvg;
            const activitiesInTripCcy = costBreakdown.activitiesTotal;
            const stayInTripCcy = costBreakdown.accommodationTotal;

            // Display conversion (user currency).
            const converted = convertToUserCurrency(totalInTripCcy);
            const showConverted = conversionEnabled && converted !== null;

            const activitiesConv = convertToUserCurrency(activitiesInTripCcy);
            const stayConv = convertToUserCurrency(stayInTripCcy);
            const dailyConv = convertToUserCurrency(dailyAvgInTripCcy);
            const additiveConv =
              additiveInTripCcy !== null ? convertToUserCurrency(additiveInTripCcy) : null;

            const activitiesDisplay = showConverted && activitiesConv !== null
              ? formatBudget(activitiesConv, userCurrency)
              : `${currency} ${activitiesInTripCcy.toLocaleString()}`;
            const stayDisplay = showConverted && stayConv !== null
              ? formatBudget(stayConv, userCurrency)
              : `${currency} ${stayInTripCcy.toLocaleString()}`;
            const dailyDisplay = showConverted && dailyConv !== null
              ? formatBudget(dailyConv, userCurrency)
              : `${currency} ${dailyAvgInTripCcy.toLocaleString()}`;
            const additiveDisplay =
              additiveInTripCcy !== null
                ? showConverted && additiveConv !== null
                  ? formatBudget(additiveConv, userCurrency)
                  : `${currency} ${Math.round(additiveInTripCcy).toLocaleString()}`
                : null;

            const isLlmCorrected = result.estimation_method === "llm_corrected";

            return (
              <div className="relative rounded-3xl overflow-hidden bg-[hsl(180_25%_10%)] text-white shadow-[0_20px_50px_-20px_rgba(13,148,136,0.45)]">
                {/* Hero amount block */}
                <div className="relative px-6 pt-6 pb-5 overflow-hidden">
                  {/* Ambient glows */}
                  <div className="absolute -top-20 -right-16 w-64 h-64 rounded-full bg-[#0D9488]/30 blur-3xl pointer-events-none" />
                  <div className="absolute -bottom-24 -left-10 w-56 h-56 rounded-full bg-[#0D9488]/15 blur-3xl pointer-events-none" />
                  {/* Grid texture */}
                  <div
                    className="absolute inset-0 opacity-[0.035] pointer-events-none"
                    style={{
                      backgroundImage:
                        "linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)",
                      backgroundSize: "24px 24px",
                    }}
                  />

                  <div className="relative flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-3 flex-wrap">
                        <div className="w-6 h-6 rounded-md bg-white/10 backdrop-blur-sm flex items-center justify-center">
                          <Wallet className="h-3 w-3 text-[#5EEAD4]" />
                        </div>
                        <span className="text-[10px] uppercase tracking-[0.18em] font-medium text-white/60">Estimated budget · per person</span>
                        {isLlmCorrected && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] uppercase tracking-wider font-semibold bg-amber-400/15 text-amber-200 border border-amber-400/20">
                            Estimated
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-medium text-white/50 tabular-nums tracking-wider">{showConverted ? userCurrency : currency}</span>
                        <span className="text-[40px] sm:text-[44px] font-semibold tracking-tight text-white tabular-nums leading-none">
                          {showConverted
                            ? converted!.toLocaleString(undefined, { maximumFractionDigits: 0 })
                            : Math.round(totalInTripCcy).toLocaleString()}
                        </span>
                      </div>
                      {showConverted && (
                        <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-white/50 font-mono tabular-nums">
                          <span className="inline-block w-1 h-1 rounded-full bg-[#5EEAD4]" />
                          ≈ {currency} {Math.round(totalInTripCcy).toLocaleString()} locally
                        </div>
                      )}
                    </div>

                    <button
                      onClick={() => setCostOpen(!costOpen)}
                      className="shrink-0 h-9 w-9 rounded-full bg-white/10 hover:bg-white/15 backdrop-blur-sm flex items-center justify-center transition-colors"
                      aria-label={costOpen ? "Hide breakdown" : "Show breakdown"}
                    >
                      <ChevronDown className={`h-4 w-4 text-white transition-transform duration-200 ${costOpen ? "rotate-180" : ""}`} />
                    </button>
                  </div>

                  {/* Stacked progress bar */}
                  <div className="relative mt-5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden flex">
                    {costBreakdown.categories.map(([cat, amount]) => {
                      const pct = costBreakdown.total > 0 ? (amount / costBreakdown.total) * 100 : 0;
                      return (
                        <div
                          key={cat}
                          style={{ width: `${pct}%`, background: getCategoryColor(cat) }}
                          className="h-full"
                        />
                      );
                    })}
                  </div>

                  {/* Stat tiles */}
                  <div className="relative mt-4 grid grid-cols-3 gap-2">
                    {[
                      { label: "Activities", value: activitiesDisplay },
                      { label: "Stay", value: stayDisplay },
                      { label: "Per day", value: dailyDisplay },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="rounded-xl bg-white/[0.06] backdrop-blur-sm px-3 py-2.5 border border-white/[0.06]"
                      >
                        <div className="text-[9px] uppercase tracking-[0.14em] text-white/50 font-medium">{s.label}</div>
                        <div className="mt-1 text-[13px] font-mono font-medium text-white tabular-nums truncate">{s.value}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Category breakdown */}
                {costOpen && (
                  <div className="px-6 py-5 border-t border-white/[0.08] bg-[hsl(180_25%_8%)] animate-fade-in">
                    <div className="flex items-center justify-between mb-4">
                      <div className="text-[10px] uppercase tracking-[0.18em] font-medium text-white/50">Breakdown</div>
                      <div className="text-[10px] uppercase tracking-wider text-white/40">{costBreakdown.categories.length}{showAdditiveLine ? " + 1" : ""} categories</div>
                    </div>
                    <div className="space-y-3">
                      {costBreakdown.categories.map(([cat, amount]) => {
                        const pct = costBreakdown.total > 0 ? (amount / costBreakdown.total) * 100 : 0;
                        const catConverted = convertToUserCurrency(amount);
                        const catShowConverted = conversionEnabled && catConverted !== null;
                        const catDisplay = catShowConverted
                          ? formatBudget(catConverted!, userCurrency)
                          : `${currency} ${Math.round(amount).toLocaleString()}`;
                        const color = getCategoryColor(cat);
                        return (
                          <div key={cat} className="flex items-center gap-3">
                            <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: color }} />
                            <span className="text-xs text-white/80 flex-1 truncate capitalize">{cat}</span>
                            <span className="text-[10px] text-white/40 font-mono tabular-nums w-10 text-right">{pct.toFixed(0)}%</span>
                            <span className="text-xs font-mono text-white tabular-nums w-24 text-right">{catDisplay}</span>
                          </div>
                        );
                      })}
                      {showAdditiveLine && additiveDisplay && additiveInTripCcy !== null && (
                        <div className="flex items-center gap-3">
                          <span className="inline-block w-2 h-2 rounded-full shrink-0 bg-[#94A3B8]" />
                          <span className="text-xs text-white/80 flex-1 inline-flex items-center gap-1.5 min-w-0">
                            <span className="truncate">Daily living estimate</span>
                            <Popover open={dailyLivingInfoOpen} onOpenChange={setDailyLivingInfoOpen}>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  aria-label="What's in daily living estimate"
                                  onClick={(e) => {
                                    // Defensive: explicit toggle so the popover
                                    // works even when an ancestor swallows the
                                    // pointerdown Radix uses by default.
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setDailyLivingInfoOpen((v) => !v);
                                  }}
                                  onMouseEnter={() => setDailyLivingInfoOpen(true)}
                                  className="shrink-0 inline-flex items-center justify-center text-white/40 hover:text-white/70 transition-colors"
                                >
                                  <Info className="h-3 w-3" />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent
                                side="top"
                                align="center"
                                sideOffset={6}
                                onOpenAutoFocus={(e) => e.preventDefault()}
                                className="max-w-[240px] w-auto text-[11px] p-2.5 z-[100]"
                              >
                                Estimated breakfasts, local transport, tips, drinks, and snacks not in your itinerary.
                              </PopoverContent>
                            </Popover>
                          </span>
                          <span className="text-[10px] text-white/40 font-mono tabular-nums w-10 text-right">
                            {totalInTripCcy > 0
                              ? `${Math.round((additiveInTripCcy / totalInTripCcy) * 100)}%`
                              : "0%"}
                          </span>
                          <span className="text-xs font-mono text-white tabular-nums w-24 text-right">{additiveDisplay}</span>
                        </div>
                      )}
                    </div>
                    {canShowAdditive && (
                      <div className="mt-5 flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-medium text-white/80">Only calculate itinerary</div>
                          <div className="text-[10px] text-white/45 mt-0.5">
                            Hides the daily living estimate from the total.
                          </div>
                        </div>
                        <Switch
                          checked={itineraryOnly}
                          onCheckedChange={setItineraryOnly}
                          aria-label="Only count scheduled itinerary in the total"
                        />
                      </div>
                    )}
                    <div className="mt-5 pt-4 border-t border-white/[0.08] flex items-center justify-between">
                      <span className="text-[11px] uppercase tracking-[0.14em] text-white/60 font-medium">Total per person</span>
                      <span className="text-base font-mono font-semibold text-[#5EEAD4] tabular-nums">
                        {showConverted ? userCurrency : currency} {(showConverted ? converted! : Math.round(totalInTripCcy)).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                    <p className="text-[10px] text-white/40 mt-3">Based on typical prices · actual costs may vary by season and availability.</p>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Divider before destinations */}
        <div className="mx-4 border-t border-border mb-2" />

        </>)}{/* end !streaming overview */}

        {/* Streaming-only: dark budget skeleton so the visual rhythm matches
            the final state instead of leaving a blank gap above the day cards. */}
        {streaming && (
          <div className="mx-4 mb-6">
            <div className="relative rounded-3xl overflow-hidden bg-[hsl(180_25%_10%)] text-white shadow-[0_20px_50px_-20px_rgba(13,148,136,0.45)]">
              <div className="relative px-6 pt-6 pb-5 overflow-hidden">
                <div className="absolute -top-20 -right-16 w-64 h-64 rounded-full bg-[#0D9488]/30 blur-3xl pointer-events-none" />
                <div className="absolute -bottom-24 -left-10 w-56 h-56 rounded-full bg-[#0D9488]/15 blur-3xl pointer-events-none" />
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-6 h-6 rounded-md bg-white/10" />
                  <div className="h-2.5 w-44 rounded bg-white/15 animate-pulse" />
                </div>
                <div className="h-10 w-40 rounded bg-white/20 animate-pulse" />
                <div className="mt-5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full w-1/3 rounded-full bg-[#0D9488]/70 animate-pulse" />
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="rounded-xl bg-white/[0.06] border border-white/[0.06] px-3 py-2.5 space-y-1.5">
                      <div className="h-2 w-12 rounded bg-white/15 animate-pulse" />
                      <div className="h-3 w-16 rounded bg-white/25 animate-pulse" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Adjustment notice — when LLM dropped/trimmed destinations */}
        {result.adjustment_notice && (
          <div className="mx-4 mb-3 flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 px-3 py-2.5">
            <Bell className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <span className="text-[12px] text-amber-900 dark:text-amber-200 leading-snug">
              {result.adjustment_notice}
            </span>
          </div>
        )}

        {/* Single draft notice — replaces per-day repetitions */}
        {standalone && (
          <div className="mx-4 mb-3 flex items-start gap-2 rounded-xl bg-muted/40 border border-dashed border-border px-3 py-2.5">
            <span className="text-[11px] text-muted-foreground leading-snug">
              💬 Comments unlock once you create the trip. Save it and invite your group to start the conversation.
            </span>
          </div>
        )}

        {/* Group ideas strip — discoverable inline on the AI plan view */}
        {!standalone && !streaming && tripId && (
          <div className="mx-4 mb-4">
            <TripIdeasStrip tripId={tripId} />
          </div>
        )}

        {/* ===== PER-DESTINATION CONTENT ===== */}
        {result.destinations.map((dest, destIdx) => {
          const destDays = allDays.filter(
            (d) => d.date >= dest.start_date && d.date <= dest.end_date
          );
          const firstDay = destDays[0]?.day_number || 1;
          const lastDay = destDays[destDays.length - 1]?.day_number || firstDay;
          const dayRange2 = firstDay === lastDay ? `Day ${firstDay}` : `Days ${firstDay}–${lastDay}`;

          // Transit pseudo-leg: render a slim "Travel: A → B" card instead
          // of the full destination layout (no hero, no hotel, no day cards).
          // Transit pseudo-legs are now rendered as a compact inter-leg
          // transit card at the top of the next real destination — skip the
          // standalone block entirely to avoid duplication.
          if (dest.kind === "transit") {
            return null;
          }

          // Find the previous real destination (skipping transit pseudo-legs)
          // and any transit metadata in between, so we can render an inter-leg
          // transit card at the top of every destination after the first.
          let prevRealDest: typeof dest | null = null;
          let interTransit: any = null;
          for (let j = destIdx - 1; j >= 0; j--) {
            const d = result.destinations[j];
            if ((d.kind ?? "destination") === "transit") {
              if (!interTransit) interTransit = (d as any).transit ?? {};
            } else {
              prevRealDest = d;
              break;
            }
          }

          return (
            <div key={destIdx}>
              {prevRealDest && (
                <InterLegTransitCard
                  from={prevRealDest.name}
                  to={dest.name}
                  mode={interTransit?.transit_type ?? null}
                  durationHours={typeof interTransit?.estimated_duration_hours === "number" ? interTransit.estimated_duration_hours : null}
                  arrivalDate={dest.start_date ?? null}
                />
              )}
              <div id={`section-dest-${dest.name}`} className={rc} style={revealStyle(`dest-${destIdx}`)}>
                <DestinationSection
                  name={dest.name}
                  startDate={dest.start_date}
                  endDate={dest.end_date}
                  intro={dest.intro}
                  dayRange={dayRange2}
                  dateMode={dateMode}
                />
              </div>

              {/* Accommodation card per destination — apply optimistic swap override if any */}
              {(() => {
                const override = hotelOverrides[destIdx];
                const baseAccom = dest.accommodation as any;
                if (!baseAccom) return null;
                const accom = override
                  ? {
                      ...baseAccom,
                      ...override,
                      // Preserve the original alternatives pool so further swaps still work
                      alternatives: baseAccom.alternatives ?? [],
                    }
                  : baseAccom;
                return (
                  <AccommodationCard
                    name={accom.title || accom.name || "Stay"}
                    description={accom.description ?? null}
                    proTip={accom.pro_tip ?? accom.tips ?? null}
                    photos={accom.photos}
                    rating={accom.rating ?? null}
                    userRatingCount={accom.user_rating_count ?? null}
                    priceLevel={accom.price_level ?? null}
                    priceRange={accom.priceRange ?? null}
                    neighborhood={accom.neighborhood ?? null}
                    googleMapsUrl={accom.google_maps_url ?? null}
                    bookingUrl={accom.booking_url ?? null}
                    bookingPartner={accom.booking_partner ?? null}
                    locationHint={dest.name}
                    checkInDate={dest.start_date || null}
                    checkOutDate={dest.end_date || null}
                    alternatives={Array.isArray(accom.alternatives) ? accom.alternatives : []}
                    onSwap={(newHotel) => handleSwapHotel(destIdx, newHotel)}
                  />
                );
              })()}
              {!dest.accommodation && (
                <div
                  className="mx-4 mb-4 rounded-2xl overflow-hidden border border-border bg-card shadow-sm"
                  aria-label="Loading accommodation"
                  aria-busy="true"
                >
                  {/* Hero image area — matches AccommodationCard h-[280px] */}
                  <div className="relative w-full h-[260px] sm:h-[300px] bg-muted overflow-hidden">
                    <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-muted via-muted/60 to-muted" />
                    <div className="absolute inset-0 bg-gradient-to-t from-[hsl(180_25%_8%)]/85 via-[hsl(180_25%_8%)]/25 to-transparent" />
                    <div className="absolute top-3 left-3 h-5 w-20 rounded-full bg-white/15 backdrop-blur-md" />
                    <div className="absolute inset-x-0 bottom-0 px-4 pb-4 pt-12 space-y-2">
                      <div className="h-5 w-2/3 rounded bg-white/25 animate-pulse" />
                      <div className="h-3 w-1/3 rounded bg-white/20 animate-pulse" />
                    </div>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between">
                    <div className="h-3 w-24 rounded bg-muted animate-pulse" />
                    <div className="h-7 w-32 rounded-lg bg-[#0D9488]/30 animate-pulse" />
                  </div>
                </div>
              )}

              {/* Day cards */}
              <div className="space-y-4 px-4 pb-6">
                {destDays.map((day) => (
                  <div key={day.date} className={rc} style={revealStyle(`day-${day.day_number}`)}>
                  <DayCardReveal
                    justCompleted={!!streaming && (streamingCompletedDays?.includes(day.day_number) ?? false)}
                  >
                  <DaySection
                    day={day}
                    planId={planId || null}
                    isDraft={!!standalone}
                    destinationName={dest.name}
                    result={result}
                    allDays={allDays}
                    refinedCoords={coordsVersion >= 0 ? refinedCoords : refinedCoords}
                    onRequestChange={(dd, i, a) => state.requestAlternatives(dd, i, a, tripId)}
                    onRequestDescribedChange={(dd, i, a, desc) => state.requestAlternatives(dd, i, a, tripId, desc)}
                    onCustomPlaceSwap={(dd, i, name) => state.requestCustomPlaceSwap(dd, i, name, result.destinations.find(d => {
                      const destDays2 = allDays.filter(day => day.date >= d.start_date && day.date <= d.end_date);
                      return destDays2.some(day => day.date === dd);
                    })?.name || dest.name)}
                    onRemoveActivity={(dd, i, a) => state.removeActivity(dd, i, a)}
                    isActivityRemoved={state.isActivityRemoved}
                    onAddLocalActivity={(dd, a) => state.addLocalActivity(dd, a)}
                    getLocalAdditions={state.getLocalAdditions}
                    getReplacedActivity={state.getReplacedActivity}
                    onCoordsRefined={handleCoordsRefined}
                    onOpenDayMap={openDayMap}
                    skeleton={!!streamingDayNumbers?.has(day.day_number)}
                    costFormatter={activityCostFormatter}
                    dateMode={dateMode}
                    readOnly={effectiveReadOnly}
                    authGate={authGate}
                  />
                  </DayCardReveal>
                  </div>
                ))}
              </div>

              {dest.transport_to_next && (
                <TransportCard
                  from={dest.transport_to_next.from}
                  to={dest.transport_to_next.to}
                  mode={dest.transport_to_next.mode}
                  duration={dest.transport_to_next.duration}
                />
              )}
            </div>
          );
        })}

        {/* Visa & entry requirements + Packing — only once streaming complete.
            Both depend on data that arrives in trip_complete (country_iso /
            packing_suggestions). */}
        {!streaming && (
          <>
            <div id="section-entry" className={cn(rc)} style={revealStyle("packing")}>
              <EntryRequirementsPreview
                destinationCountryIso={result.destination_country_iso ?? null}
                tripLengthDays={allDays.length || 7}
                authGate={authGate}
              />
            </div>

            {hasPacking && (
              <div className={cn(rc)} style={revealStyle("packing")}>
                <PackingCard
                  items={result.packing_suggestions}
                  open={packingOpen}
                  onToggle={() => setPackingOpen(!packingOpen)}
                />
              </div>
            )}
          </>
        )}

        {/* Trip-level discussion moved into Group Activity panel */}

        {/* Bottom spacer — clears floating CTAs + safe area */}
        <div className="h-24" />
      </div>

      {/* Floating glassmorphic action cluster (CTAs + Group Chat) — hidden when map is fullscreen */}
      <div
        className={cn("fixed left-0 right-0 z-40 flex justify-center px-4 pointer-events-none", rc, mapState === "full" && "hidden")}
        style={{ ...revealStyle("complete"), bottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)" }}
      >
        <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-white/60 backdrop-blur-2xl border border-white/40 shadow-[0_8px_32px_rgba(0,0,0,0.12)] p-1.5">
          {standalone ? (
            <>
              <button
                type="button"
                onClick={() => (gated || readOnly ? onRegenerate() : setEditTripOpen(true))}
                disabled={!!streaming}
                className="h-9 px-3.5 rounded-full text-[13px] font-semibold text-foreground/80 hover:bg-white/60 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" /> {regenerateLabel ?? "Regenerate"}
              </button>
              {onSaveDraft && (
                <button
                  type="button"
                  onClick={onSaveDraft}
                  disabled={!!streaming}
                  className="h-9 px-3.5 rounded-full text-[13px] font-semibold text-foreground/80 hover:bg-white/60 disabled:opacity-50 transition-colors"
                >
                  Save draft
                </button>
              )}
              {onCreateTrip && (
                <button
                  type="button"
                  onClick={onCreateTrip}
                  disabled={creatingTrip || !!streaming}
                  title={streaming ? "Available once your trip finishes generating" : undefined}
                  className="h-9 px-4 rounded-full text-[13px] font-semibold bg-[#0D9488] hover:bg-[#0D9488]/90 text-white shadow-md disabled:opacity-60 transition-colors"
                >
                  {creatingTrip ? "Creating..." : streaming ? "Generating…" : (createLabel ?? "Create trip")}
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onShare ?? handleShare}
                className="h-9 px-3.5 rounded-full text-[13px] font-semibold text-foreground/80 hover:bg-white/60 transition-colors inline-flex items-center gap-1.5"
              >
                <Share2 className="h-3.5 w-3.5" /> Share
              </button>
              <button
                type="button"
                onClick={() => setEditTripOpen(true)}
                className="h-9 px-3.5 rounded-full text-[13px] font-semibold text-foreground/80 hover:bg-white/60 transition-colors inline-flex items-center gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Regenerate
              </button>
              {planId && (
                <>
                  <span className="h-5 w-px bg-foreground/10 mx-0.5" aria-hidden />
                  <button
                    type="button"
                    onClick={() => setGroupActivityOpen(true)}
                    className="h-9 px-3.5 rounded-full text-[13px] font-semibold bg-[#0D9488] hover:bg-[#0D9488]/90 text-white shadow-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Users className="h-3.5 w-3.5 shrink-0" /> <span className="whitespace-nowrap">Group Chat</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-white/90 animate-pulse" />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      </div>{/* end scroll area */}

      {/* Sliding map panel */}
      <MapSlidePanel
        result={result}
        allDays={allDays}
        refinedCoords={coordsVersion >= 0 ? refinedCoords : refinedCoords}
        totalActivities={totalActivities}
        state={mapState}
        onStateChange={(s) => {
          setMapStatePersisted(s);
          if (s === "closed") setMapActiveDayIndex(-1);
        }}
        activeDayIndex={mapActiveDayIndex}
        onActiveDayChange={setMapActiveDayIndex}
      />

      {/* Overlays (outside flex layout) */}
      {/* Group Chat for non-draft trips is rendered inline in the floating action cluster above */}

      {planId && standalone && mapState !== "full" && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              className="fixed right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-muted text-muted-foreground border border-border shadow-lg hover:bg-muted/80 transition-all duration-200 animate-in fade-in slide-in-from-bottom-4"
              style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 9rem)" }}
              aria-label="Group chat is locked — tap to learn more"
            >
              <LockIcon className="h-3.5 w-3.5 opacity-70" />
              <span className="text-xs font-semibold">Group Chat</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-background/80 font-medium">Locked</span>
            </button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="end"
            sideOffset={10}
            className="w-[280px] p-4 rounded-2xl border border-border shadow-xl"
          >
            <div className="flex items-start gap-3">
              <Users className="h-5 w-5 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-foreground leading-tight">
                  Group chat is locked
                </p>
                <p className="text-[12px] text-muted-foreground leading-snug mt-1">
                  Create the trip and invite your travel buddies to start chatting together.
                </p>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      )}

      {/* Group Activity Panel — never opens in draft mode */}
      {groupActivityOpen && planId && !standalone && (
        <GroupActivityPanel
          planId={planId}
          result={result}
          allDays={allDays}
          onScrollTo={scrollToSection}
          onClose={() => setGroupActivityOpen(false)}
        />
      )}

      {state.alternativesFor && (
        <AlternativesSheet
          activity={state.alternativesFor.activity}
          alternatives={state.alternatives}
          loading={state.loadingAlternatives}
          destinationName={result.destinations.find(d => {
            const dDays = allDays.filter(day => day.date >= d.start_date && day.date <= d.end_date);
            return dDays.some(day => day.date === state.alternativesFor?.dayDate);
          })?.name || ""}
          onSelect={(alt) => {
            if (state.alternativesFor) {
              state.replaceActivity(state.alternativesFor.dayDate, state.alternativesFor.activityIndex, alt);
            }
            state.setAlternativesFor(null);
          }}
          onClose={() => state.setAlternativesFor(null)}
        />
      )}

      {/* Edit Trip Sheet */}
      {editTripOpen && (
        <EditTripSheet
          result={result}
          onRegenerate={(prompt) => {
            setEditTripOpen(false);
            toast.info("Regenerating plan...");
            onRegenerate(prompt);
          }}
          onClose={() => setEditTripOpen(false)}
        />
      )}

      {/* Concierge panel hidden behind CONCIERGE_ENABLED flag for launch.
          No UI entry point currently opens this in TripResultsView, but kept
          gated for symmetry with TripDashboard. */}
      {CONCIERGE_ENABLED && !standalone && (
        <ConciergePanel
          tripId={tripId}
          open={conciergeOpen}
          onClose={() => setConciergeOpen(false)}
          tripResult={result}
          onAddToPlan={(dayDate, activity) => state.addLocalActivity(dayDate, activity)}
        />
      )}
    </div>,
    document.body
  );
}
