import { useState, useCallback, useMemo, useRef, useEffect, Component, type ReactNode } from "react";

import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { format } from "date-fns";
import {
  Sparkles, AlertTriangle, Vote, FileText, Receipt, ChevronRight,
  Plane, GripVertical, Check, ArrowUpDown, Camera, Plus, CalendarDays, CloudOff,
} from "lucide-react";
import { QuickAddExpense } from "@/components/expenses/QuickAddExpense";
import { TripTimeline } from "./TripTimeline";
import { DashboardSkeleton } from "./DashboardSkeleton";
import { calcNetBalances, convertAmount, fxSnapshotOf } from "@/lib/settlementCalc";
import { fetchEurRates, crossCalculateRates } from "@/lib/fetchCrossRates";
import { useOutboxSnapshot } from "@/hooks/useExpenseOutbox";
import { IconTile } from "@/components/ui/IconTile";
import { SharedItemsSection } from "./SharedItemsSection";
import { TravellersSection } from "./TravellersSection";
import { TripBuilderFlow } from "@/components/trip-builder/TripBuilderFlow";
import { Button } from "@/components/ui/button";
import { ConciergePanel } from "@/components/concierge/ConciergePanel";
import { CONCIERGE_ENABLED } from "@/lib/featureFlags";
import { captureReactError } from "@/lib/sentry";
import {
  DndContext, rectIntersection, PointerSensor, TouchSensor,
  useSensor, useSensors, DragOverlay, type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext, verticalListSortingStrategy,
  useSortable, arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";


// Error boundary for the trip builder
class BuilderErrorBoundary extends Component<
  { children: ReactNode; onClose: () => void },
  { hasError: boolean; error: Error | null; componentStack: string | null }
> {
  constructor(props: { children: ReactNode; onClose: () => void }) {
    super(props);
    this.state = { hasError: false, error: null, componentStack: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidCatch(err: Error, info: React.ErrorInfo) {
    console.error("[BuilderErrorBoundary] Caught error:", err);
    console.error("[BuilderErrorBoundary] name:", err.name);
    console.error("[BuilderErrorBoundary] message:", err.message);
    console.error("[BuilderErrorBoundary] stack:\n" + (err.stack ?? "(no stack)"));
    console.error("[BuilderErrorBoundary] componentStack:" + (info.componentStack ?? "(none)"));
    captureReactError(err, info.componentStack);
    this.setState({ componentStack: info.componentStack ?? null });
  }
  render() {
    if (this.state.hasError) {
      const { error, componentStack } = this.state;
      return (
        <div className="fixed inset-0 z-50 bg-background flex items-center justify-center p-6">
          <div className="text-center max-w-md space-y-4">
            <AlertTriangle className="h-10 w-10 text-destructive mx-auto" />
            <h2 className="text-lg font-semibold">Something went wrong</h2>
            <p className="text-sm text-muted-foreground">The trip builder encountered an error.</p>
            {error && (
              <details className="rounded-lg border border-border bg-muted/30 p-3 text-left text-xs">
                <summary className="cursor-pointer font-medium select-none break-words">
                  {error.name}: {error.message}
                </summary>
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-muted-foreground">
{error.stack || "(no stack)"}
{componentStack ? `\n--- Component stack ---${componentStack}` : ""}
                </pre>
              </details>
            )}
            <Button onClick={this.props.onClose} className="rounded-xl">Close</Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function BuilderWrapper({ tripId, onClose, onShare }: { tripId: string; onClose: () => void; onShare?: () => void }) {
  return (
    <BuilderErrorBoundary onClose={onClose}>
      <TripBuilderFlow tripId={tripId} onClose={onClose} onShare={onShare} />
    </BuilderErrorBoundary>
  );
}


const HORIZONTAL_IDS = new Set(["decisions", "bookings"]);

function SortableSection({ id, editMode, children }: { id: string; editMode: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !editMode,
    animateLayoutChanges: () => true,
  });

  // Use dnd-kit's CSS.Transform for proper sortable animation of OTHER items.
  // The dragged item itself is rendered in DragOverlay, so we hide it here.
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: transition ?? "transform 220ms cubic-bezier(0.2, 0, 0, 1)",
    opacity: isDragging ? 0 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      // Sections that render nothing (e.g. travellers with no passports) take no gap.
      className={`relative [&:has(>div:empty)]:hidden ${editMode && !isDragging ? "animate-wiggle" : ""}`}
      {...(editMode ? attributes : {})}
    >
      {children}
      {editMode && (
        <button
          ref={setActivatorNodeRef}
          {...listeners}
          type="button"
          className="absolute inset-0 z-20 rounded-2xl cursor-grab active:cursor-grabbing touch-none ring-1 ring-foreground/10"
          aria-label="Drag to reorder"
        />
      )}
    </div>
  );
}

// Lightweight static clone for the DragOverlay (no sortable hooks)
function DragPreview({ children }: { children: ReactNode }) {
  return (
    <div
      className="relative rounded-2xl"
      style={{
        boxShadow: "0 20px 50px -10px rgba(0,0,0,0.25), 0 8px 20px -8px rgba(0,0,0,0.18)",
        transform: "scale(1.02)",
        cursor: "grabbing",
      }}
    >
      {children}
    </div>
  );
}

interface TripDashboardProps {
  tripId: string;
  routeLocked: boolean;
  settlementCurrency: string;
  myRole: string | undefined;
  startDate: string | null;
  endDate: string | null;
  tripName?: string;
  coverPhoto?: string;
  onBuilderToggle?: (open: boolean) => void;
  onShareOpen?: () => void;
}

export function TripDashboard({ tripId, routeLocked, settlementCurrency, myRole, startDate, endDate, tripName, coverPhoto, onBuilderToggle, onShareOpen }: TripDashboardProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const userId = user?.id;
  const today = new Date();
  const todayStr = today.toISOString().split("T")[0];
  const [builderOpen, setBuilderOpen] = useState(false);
  const [conciergeOpen, setConciergeOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Quick add-expense from the dashboard. "Scan receipt" opens the camera
  // straight from the tap (must be a direct user gesture on iOS), then the
  // sheet opens and scans the captured photo.
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddMounted, setQuickAddMounted] = useState(false);
  const [quickReceipt, setQuickReceipt] = useState<File | null>(null);
  const quickScanInputRef = useRef<HTMLInputElement>(null);
  const openQuickAdd = (receipt: File | null) => {
    setQuickReceipt(receipt);
    setQuickAddMounted(true);
    setQuickAddOpen(true);
  };

  // ─── Sortable section ordering (hooks must be before early returns) ───
  const STORAGE_KEY = `dashboard-order-${tripId}`;
  // "timeline" replaced the old "flights" card and absorbs the Bookings tile;
  // stale ids in saved orders are dropped by the merge below.
  const DEFAULT_ORDER = ["expenses", "timeline", "ai-hero", "decisions", "travellers", "itinerary", "packing"];

  const [sectionOrder, setSectionOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        let parsed = JSON.parse(saved) as string[];
        // Migrate old combined key to separate keys
        const comboIdx = parsed.indexOf("decisions-bookings");
        if (comboIdx !== -1) {
          parsed.splice(comboIdx, 1, "decisions", "bookings");
        }
        const merged = parsed.filter((s) => DEFAULT_ORDER.includes(s));
        // Insert new sections at their default position instead of appending
        for (let i = 0; i < DEFAULT_ORDER.length; i++) {
          const s = DEFAULT_ORDER[i];
          if (!merged.includes(s)) {
            // Find the best insertion point based on default order neighbors
            const prevInDefault = DEFAULT_ORDER[i - 1];
            const insertAfter = prevInDefault ? merged.indexOf(prevInDefault) : -1;
            merged.splice(insertAfter + 1, 0, s);
          }
        }
        return merged;
      }
    } catch { /* ignore */ }
    return DEFAULT_ORDER;
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 80, tolerance: 6 } }),
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(event.active.id as string);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try { navigator.vibrate?.(8); } catch { /* ignore */ }
    }
  }, []);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setSectionOrder((prev) => {
      const oldIdx = prev.indexOf(active.id as string);
      const newIdx = prev.indexOf(over.id as string);
      const next = arrayMove(prev, oldIdx, newIdx);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [STORAGE_KEY]);

  const handleDragCancel = useCallback(() => setActiveId(null), []);

  const { data: aiPlanData } = useQuery({
    queryKey: ["trip-ai-plan", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ai_trip_plans")
        .select("id, result")
        .eq("trip_id", tripId)
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      return (data?.[0] as { id: string; result: any } | undefined) ?? null;
    },
    enabled: !!userId,
  });

  // Group activity in the last 7 days (comments on items + plan + ideas, by other members).
  const sinceIso = useMemo(
    () => new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    [],
  );

  const { data: groupActivity } = useQuery({
    queryKey: ["trip-group-activity", tripId, aiPlanData?.id ?? null],
    queryFn: async () => {
      const planId = aiPlanData?.id;
      const [commentsRes, planCommentsRes, ideasRes] = await Promise.all([
        supabase.from("comments").select("id", { count: "exact", head: true })
          .eq("trip_id", tripId).gt("created_at", sinceIso).neq("user_id", userId ?? ""),
        planId
          ? (supabase.from("plan_activity_comments" as any) as any)
              .select("id", { count: "exact", head: true })
              .gt("created_at", sinceIso).neq("user_id", userId ?? "")
              .eq("plan_id", planId)
          : Promise.resolve({ count: 0 }),
        (supabase.from("trip_ideas" as any) as any)
          .select("id", { count: "exact", head: true })
          .eq("trip_id", tripId).gt("created_at", sinceIso).neq("created_by", userId ?? ""),
      ]);
      return {
        comments: (commentsRes.count ?? 0) + ((planCommentsRes as any).count ?? 0),
        ideas: ideasRes.count ?? 0,
      };
    },
    enabled: !!userId && !!tripId,
    staleTime: 30_000,
  });

  const hasPlan = !!aiPlanData;

  const toggleBuilder = (open: boolean) => {
    setBuilderOpen(open);
    onBuilderToggle?.(open);
  };

  const tripEnded = endDate ? new Date(endDate) < new Date(todayStr) : false;

  // Route stops
  const { data: stops, isLoading: stopsLoading } = useQuery({
    queryKey: ["trip-route-stops", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_route_stops").select("*").eq("trip_id", tripId).order("start_date");
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });

  // --- DECISIONS data ---
  const { data: proposals, isLoading: proposalsLoading } = useQuery({
    queryKey: ["trip-proposals", tripId],
    queryFn: async () => {
      const { data, error } = await supabase.from("trip_proposals").select("id").eq("trip_id", tripId);
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });

  const { data: myReactions } = useQuery({
    queryKey: ["my-reactions", tripId],
    queryFn: async () => {
      if (!userId || !proposals?.length) return [];
      const { data, error } = await supabase.from("proposal_reactions").select("proposal_id").eq("user_id", userId).in("proposal_id", proposals.map((p) => p.id));
      if (error) throw error;
      return data;
    },
    enabled: !!userId && !!proposals?.length,
  });

  const { data: dateOptions } = useQuery({
    queryKey: ["trip-date-options", tripId],
    queryFn: async () => {
      if (!proposals?.length) return [];
      const { data, error } = await supabase.from("proposal_date_options").select("id, proposal_id").in("proposal_id", proposals.map((p) => p.id));
      if (error) throw error;
      return data;
    },
    enabled: !!proposals?.length,
  });

  const { data: myDateVotes } = useQuery({
    queryKey: ["my-date-votes", tripId],
    queryFn: async () => {
      if (!userId || !dateOptions?.length) return [];
      const { data, error } = await supabase.from("date_option_votes").select("date_option_id").eq("user_id", userId).in("date_option_id", dateOptions.map((d) => d.id));
      if (error) throw error;
      return data;
    },
    enabled: !!userId && !!dateOptions?.length,
  });

  const { data: polls, isLoading: pollsLoading } = useQuery({
    queryKey: ["trip-polls", tripId],
    queryFn: async () => {
      const { data, error } = await supabase.from("polls").select("id, status").eq("trip_id", tripId).eq("status", "open");
      if (error) throw error;
      return data;
    },
  });

  const { data: pollOptions } = useQuery({
    queryKey: ["trip-poll-options", tripId],
    queryFn: async () => {
      if (!polls?.length) return [];
      const { data, error } = await supabase.from("poll_options").select("id, poll_id").in("poll_id", polls.map((p) => p.id));
      if (error) throw error;
      return data;
    },
    enabled: !!polls?.length,
  });

  const { data: myPollVotes } = useQuery({
    queryKey: ["my-poll-votes", tripId],
    queryFn: async () => {
      if (!userId || !pollOptions?.length) return [];
      const { data, error } = await supabase.from("votes").select("poll_option_id").eq("user_id", userId).in("poll_option_id", pollOptions.map((o) => o.id));
      if (error) throw error;
      return data;
    },
    enabled: !!userId && !!pollOptions?.length,
  });

  const unreactedProposals = (proposals?.length ?? 0) - (myReactions?.length ?? 0);
  const unvotedDateOptions = (dateOptions?.length ?? 0) - (myDateVotes?.length ?? 0);
  const votedPollOptionIds = new Set(myPollVotes?.map((v) => v.poll_option_id) ?? []);
  const pollsWithoutVote = (polls ?? []).filter((p) => {
    const opts = (pollOptions ?? []).filter((o) => o.poll_id === p.id);
    return opts.length > 0 && !opts.some((o) => votedPollOptionIds.has(o.id));
  });
  const pendingVoteCount = Math.max(0, unreactedProposals) + Math.max(0, unvotedDateOptions) + pollsWithoutVote.length;
  const totalVoteActivity = (myReactions?.length ?? 0) + (myDateVotes?.length ?? 0) + (myPollVotes?.length ?? 0);

  const decisionsBadge = (() => {
    if (tripEnded) return { label: "Trip ended", color: "grey" as const };
    if (pendingVoteCount > 0) return { label: `${pendingVoteCount} pending`, color: "amber" as const };
    if (routeLocked) return { label: "Route confirmed", color: "teal" as const };
    return { label: "Not started", color: "grey" as const };
  })();

  let decisionsSummary: string;
  if (routeLocked && stops && stops.length > 0) {
    const first = stops[0]; const last = stops[stops.length - 1];
    const startValid = first.start_date && !isNaN(new Date(first.start_date).getTime());
    const endValid = last.end_date && !isNaN(new Date(last.end_date).getTime());
    decisionsSummary = startValid && endValid
      ? `${stops.length}-stop route · ${format(new Date(first.start_date), "MMM d")} – ${format(new Date(last.end_date), "MMM d")}`
      : `${stops.length}-stop route confirmed`;
  } else if (totalVoteActivity > 0 || (proposals?.length ?? 0) > 0) {
    decisionsSummary = pendingVoteCount > 0
      ? `${pendingVoteCount} vote${pendingVoteCount > 1 ? "s" : ""} pending`
      : "Route not confirmed";
  } else {
    decisionsSummary = "Share your vibe to get started";
  }

  // --- ITINERARY data ---
  const { data: itineraryItems, isLoading: itineraryLoading } = useQuery({
    queryKey: ["itinerary-items-summary", tripId],
    queryFn: async () => {
      const { data, error } = await supabase.from("itinerary_items").select("id, title, day_date, start_time").eq("trip_id", tripId).order("day_date").order("start_time");
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });

  // --- BOOKINGS data ---
  const { data: attachments, isLoading: attachmentsLoading } = useQuery({
    queryKey: ["attachments-summary", tripId],
    queryFn: async () => {
      const { data, error } = await supabase.from("attachments").select("id, type, title, created_at, created_by, booking_data, og_image_url").eq("trip_id", tripId);
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });


  // --- EXPENSES data ---
  const { data: serverExpenses, isLoading: expensesLoading } = useQuery({
    queryKey: ["expenses-summary", tripId],
    queryFn: async () => {
      const { data, error } = await supabase.from("expenses").select("id, payer_id, amount, currency, category, fx_rate, fx_base, settle_rate, settle_currency, expense_splits(user_id, share_amount)").eq("trip_id", tripId);
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });

  // Expenses saved on this phone but not synced yet count too, like on the
  // Expenses tab, so the two screens always show the same balance.
  const outbox = useOutboxSnapshot();
  const { expenses, unsyncedCount } = useMemo(() => {
    const serverIds = new Set((serverExpenses ?? []).map((e) => e.id));
    const pending = outbox.items
      .filter((i) => i.userId === userId && i.tripId === tripId && !serverIds.has(i.id))
      .map((i) => ({
        id: i.id,
        payer_id: i.expense.payer_id,
        amount: i.expense.amount,
        currency: i.expense.currency,
        category: i.expense.category,
        fx_rate: i.expense.fx_rate,
        fx_base: i.expense.fx_base,
        settle_rate: null,
        settle_currency: null,
        expense_splits: i.splits.map((sp) => ({ user_id: sp.user_id, share_amount: sp.share_amount })),
      }));
    return {
      expenses: pending.length ? [...pending, ...(serverExpenses ?? [])] : serverExpenses,
      unsyncedCount: pending.filter((p) => p.category !== "settlement").length,
    };
  }, [outbox, serverExpenses, userId, tripId]);

  const { data: rates } = useQuery({
    queryKey: ["exchange-rates-cross", settlementCurrency],
    queryFn: async () => {
      const eurRates = await fetchEurRates();
      return crossCalculateRates(eurRates, settlementCurrency);
    },
    staleTime: 1000 * 60 * 60,
    enabled: !!userId,
  });

  // Members for expenses card
  const { data: members } = useQuery({
    queryKey: ["members", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_members")
        .select("user_id, role, joined_at, attendance_status")
        .eq("trip_id", tripId)
        .order("joined_at");
      if (error) throw error;
      const userIds = data.map((m) => m.user_id);
      const { data: profiles } = await supabase.rpc("get_public_profiles", { _user_ids: userIds });
      const profileMap = new Map(profiles?.map((p) => [p.id, { name: p.display_name || "Member", avatar: p.avatar_url }]) ?? []);
      return data.map((m) => ({
        userId: m.user_id,
        displayName: profileMap.get(m.user_id)?.name || "Member",
        avatarUrl: profileMap.get(m.user_id)?.avatar || null,
        role: m.role,
        joinedAt: m.joined_at,
        attendanceStatus: (m as any).attendance_status ?? "pending",
      }));
    },
    enabled: !!userId,
  });

  const memberCount = members?.length ?? 0;

  // Compute expense balances
  let myBalance = 0;
  let totalSpent = 0;
  let balances: { userId: string; balance: number }[] = [];

  if (expenses && expenses.length > 0 && userId) {
    const mapped = expenses.map((e: any) => ({
      id: e.id, payer_id: e.payer_id, amount: Number(e.amount), currency: e.currency, category: e.category,
      fx_rate: e.fx_rate != null ? Number(e.fx_rate) : null,
      fx_base: e.fx_base ?? null,
      settle_rate: e.settle_rate != null ? Number(e.settle_rate) : null,
      settle_currency: e.settle_currency ?? null,
      splits: (e.expense_splits ?? []).map((s: any) => ({ user_id: s.user_id, share_amount: Number(s.share_amount) })),
    }));
    const result = calcNetBalances(mapped, settlementCurrency, settlementCurrency, rates ?? {}, {});
    balances = result.balances;
    const myBal = balances.find((b) => b.userId === userId);
    myBalance = myBal?.balance ?? 0;
    totalSpent = mapped.reduce((sum, e) => {
      if (e.category === "settlement") return sum;
      const converted = convertAmount(e.amount, e.currency, settlementCurrency, settlementCurrency, rates ?? {}, fxSnapshotOf(e));
      return converted != null ? sum + converted : sum;
    }, 0);
  }


  // OG image for bookings card
  const firstOgImage = (attachments ?? []).find((a) => a.og_image_url)?.og_image_url;

  const isLoading = stopsLoading || proposalsLoading || pollsLoading || itineraryLoading || attachmentsLoading || expensesLoading;

  if (isLoading && !builderOpen) {
    return <DashboardSkeleton />;
  }

  // Countdown helper
  const daysUntil = (dateStr: string | null) => {
    if (!dateStr) return null;
    const diff = Math.ceil((new Date(dateStr).getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : null;
  };

  const tripCountdown = daysUntil(startDate);

  // Itinerary card visibility: hide if AI plan exists OR no items exist
  const showItinerary = !hasPlan && (itineraryItems?.length ?? 0) > 0;


  // Section renderers
  const renderSection = (id: string) => {
    switch (id) {
      case "ai-hero": {
        let planStats: { days: number; cities: number; activities: number } | null = null;
        let todayActivities: string[] = [];
        let dayOfTrip = 0;
        let totalTripDays = 0;
        const tripIsLive = startDate && endDate
          ? new Date(todayStr) >= new Date(startDate) && new Date(todayStr) <= new Date(endDate)
          : false;

        if (aiPlanData?.result) {
          try {
            const result = aiPlanData.result as any;
            const destinations = result.destinations || [];
            const allDays = destinations.flatMap((d: any) => d.days || []);
            const allActivities = allDays.flatMap((d: any) => d.activities || []);
            const uniqueCities = new Set(destinations.map((d: any) => d.name));
            planStats = { days: allDays.length, cities: uniqueCities.size, activities: allActivities.length };
            if (tripIsLive) {
              const todayDay = allDays.find((d: any) => d.date === todayStr);
              if (todayDay?.activities) {
                todayActivities = todayDay.activities.map((a: any) => a.title).filter(Boolean);
              }
              const tripStart = new Date(startDate!);
              const tripEnd = new Date(endDate!);
              dayOfTrip = Math.floor((new Date(todayStr).getTime() - tripStart.getTime()) / (1000 * 60 * 60 * 24)) + 1;
              totalTripDays = Math.floor((tripEnd.getTime() - tripStart.getTime()) / (1000 * 60 * 60 * 24)) + 1;
            }
          } catch { /* fallback */ }
        }

        const isLiveWithPlan = hasPlan && tripIsLive;
        const isUpcomingWithPlan = hasPlan && !tripIsLive;

        const handleClick = () => {
          if (hasPlan) navigate(`/app/trips/${tripId}/plan`);
          else toggleBuilder(true);
        };

        return (
          <button
            onClick={handleClick}
            className="group relative w-full overflow-hidden rounded-2xl border border-border bg-card text-left shadow-[0_2px_14px_rgba(15,23,42,0.05)] transition-all active:scale-[0.99]"
          >

            <div className="relative p-3.5">
              {/* Header — only show day counter when live */}
              {isLiveWithPlan && dayOfTrip > 0 && totalTripDays > 0 && (
                <div className="flex items-center justify-end mb-2">
                  <span className="text-muted-foreground text-[10.5px] font-semibold uppercase tracking-[0.12em]">
                    Day {dayOfTrip}/{totalTripDays}
                  </span>
                </div>
              )}

              {/* Body */}
              {isLiveWithPlan ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-muted-foreground text-[10px] font-semibold uppercase tracking-[0.14em] mb-0.5">
                      Today
                    </p>
                    <p className="text-foreground font-semibold text-[15px] leading-snug line-clamp-2">
                      {todayActivities.length > 0
                        ? todayActivities.join(" · ")
                        : "Free day — explore at your pace"}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground/60 shrink-0" />
                </div>
              ) : isUpcomingWithPlan ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground font-medium text-[13.5px] leading-tight tracking-tight">
                      Your trip plan is ready
                    </p>
                    {planStats && (
                      <p className="text-muted-foreground text-[12px] mt-1 font-medium">
                        <span className="text-foreground font-bold tabular-nums">{planStats.activities}</span> activities planned
                      </p>
                    )}
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground/60 shrink-0" />
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <IconTile icon={Sparkles} tone="teal" />
                    <div className="min-w-0">
                    <p className="text-foreground font-semibold text-[15px] leading-tight tracking-tight">
                      Plan this trip with AI
                    </p>
                    <p className="text-muted-foreground text-[12px] mt-0.5 leading-snug">
                      Full itinerary in seconds.
                    </p>
                    </div>
                  </div>
                  <span
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11.5px] font-semibold"
                    style={{ background: "#0D9488", color: "#fff" }}
                  >
                    <Sparkles className="h-3 w-3" />
                    Generate
                  </span>
                </div>
              )}

              {/* Group activity since last visit */}
              {(groupActivity?.comments ?? 0) + (groupActivity?.ideas ?? 0) > 0 && (
                <div
                  className="relative mt-3 pt-3 flex items-center gap-2 flex-wrap"
                  style={{ borderTop: "1px solid hsl(var(--border))" }}
                >
                  <span className="flex items-center gap-1.5 text-muted-foreground text-[10.5px] font-semibold uppercase tracking-[0.12em]">
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75 animate-ping" />
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-300" />
                    </span>
                    Recent activity
                  </span>
                  {(groupActivity?.comments ?? 0) > 0 && (
                    <span
                      className="px-2 py-0.5 rounded-full text-foreground text-[10.5px] font-semibold"
                      style={{ background: "hsl(var(--muted))" }}
                    >
                      💬 {groupActivity!.comments} {groupActivity!.comments === 1 ? "comment" : "comments"}
                    </span>
                  )}
                  {(groupActivity?.ideas ?? 0) > 0 && (
                    <span
                      className="px-2 py-0.5 rounded-full text-foreground text-[10.5px] font-semibold"
                      style={{ background: "hsl(var(--muted))" }}
                    >
                      💡 {groupActivity!.ideas} {groupActivity!.ideas === 1 ? "idea" : "ideas"}
                    </span>
                  )}
                </div>
              )}
            </div>
          </button>
        );
      }
      case "expenses": {
        // Find who you owe the most to
        const oweTo = balances.filter((b) => b.userId !== userId && b.balance > 0.01);
        const topCreditor = oweTo.length > 0 ? oweTo.sort((a, b) => b.balance - a.balance)[0] : null;
        const creditorName = topCreditor ? members?.find((m) => m.userId === topCreditor.userId)?.displayName : null;
        const hasExpenses = !!(expenses && expenses.length > 0 && userId);
        const owe = myBalance < -0.01;
        const owed = myBalance > 0.01;
        const expenseCount = (expenses ?? []).filter((e: { category?: string | null }) => e.category !== "settlement").length;

        return (
          <div
            className="relative overflow-hidden rounded-2xl"
            style={{
              background: "linear-gradient(150deg, #0f766e 0%, #0D9488 45%, #0891b2 100%)",
              boxShadow: "0 4px 16px rgba(13,148,136,0.25)",
            }}
          >
            {/* Glass shine */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{ background: "linear-gradient(135deg, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0.0) 50%, rgba(255,255,255,0.04) 100%)" }}
            />

            <button
              type="button"
              onClick={() => navigate(`/app/trips/${tripId}/expenses`)}
              aria-label="Open expenses"
              className="relative flex w-full items-center gap-3 p-4 pb-3 text-left transition-opacity active:opacity-80"
            >
              {hasExpenses ? (
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{
                    color: owe ? "#fecaca" : owed ? "#6ee7b7" : "rgba(255,255,255,0.6)",
                  }}>
                    {owe ? (creditorName ? `You owe ${creditorName}` : "You owe") : owed ? "You're owed" : "All settled up"}
                  </p>
                  <p className="mt-1 text-[28px] font-extrabold leading-none tracking-tight text-white tabular-nums">
                    {fmtCurrency(Math.abs(myBalance), settlementCurrency)}
                  </p>
                  <p className="mt-2 text-[11px] text-white/70">
                    Group spent <span className="font-semibold text-white tabular-nums">{fmtCurrency(totalSpent, settlementCurrency)}</span>
                    {" · "}{expenseCount} expense{expenseCount === 1 ? "" : "s"}
                  </p>
                  {unsyncedCount > 0 && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-white/80">
                      <CloudOff className="h-3 w-3 shrink-0" />
                      Includes {unsyncedCount} not synced yet
                    </p>
                  )}
                </div>
              ) : (
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-white">Expenses</p>
                  <p className="mt-0.5 text-[12px] text-white/70">Log what you pay. Junto works out who owes whom.</p>
                </div>
              )}
              <ChevronRight className="h-4 w-4 shrink-0 text-white/50" />
            </button>

            {/* Quick actions — the most-used thing on a trip */}
            <div className="relative grid grid-cols-2 gap-2 px-4 pb-4">
              <button
                type="button"
                onClick={() => quickScanInputRef.current?.click()}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white text-[13px] font-semibold text-[#0D9488] shadow-sm transition-transform active:scale-[0.97]"
              >
                <Camera className="h-4 w-4" /> Scan receipt
              </button>
              <button
                type="button"
                onClick={() => openQuickAdd(null)}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white/15 text-[13px] font-semibold text-white ring-1 ring-inset ring-white/25 transition-transform active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" /> Add expense
              </button>
            </div>
          </div>
        );
      }

      case "timeline":
        return (
          <TripTimeline
            attachments={attachments as never}
            loading={attachmentsLoading}
            onOpenBookings={() => navigate(`/app/trips/${tripId}/bookings`)}
            onAddBooking={() => navigate(`/app/trips/${tripId}/bookings`)}
          />
        );

      case "decisions": {
        const pending = decisionsBadge.color === "amber";
        if (pending) {
          return (
            <button
              onClick={() => navigate(`/app/trips/${tripId}/decisions`)}
              className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left shadow-[0_2px_14px_rgba(15,23,42,0.05)] transition-transform active:scale-[0.99]"
            >
              <span className="relative shrink-0">
                <IconTile icon={Vote} tone="indigo" />
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white ring-2 ring-card">
                  {pendingVoteCount}
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-foreground">Your vote is needed</span>
                <span className="block text-[12px] text-muted-foreground">
                  {pendingVoteCount} open decision{pendingVoteCount === 1 ? "" : "s"} for the group
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          );
        }
        // Nothing to act on: a compact row so it doesn't compete with the cards above.
        return (
          <button
            onClick={() => navigate(`/app/trips/${tripId}/decisions`)}
            className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-2.5 text-left transition-transform active:scale-[0.99]"
          >
            <IconTile icon={Vote} tone="indigo" size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium text-foreground">Group decisions</span>
              <span className="block text-[12px] text-muted-foreground">
                {decisionsBadge.label === "Not started" ? "Nothing open right now" : decisionsBadge.label}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        );
      }

      case "itinerary":
        if (!showItinerary) return null;
        return (
          <button
            onClick={() => navigate(`/app/trips/${tripId}/itinerary`)}
            className="w-full bg-card rounded-2xl border border-border px-4 py-3 flex items-center gap-3 text-left shadow-[0_2px_14px_rgba(15,23,42,0.05)] transition-transform active:scale-[0.99]"
          >
            <IconTile icon={CalendarDays} tone="teal" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-[15px] text-foreground">Itinerary</p>
              <p className="text-[13px] text-muted-foreground mt-0.5">
                {itineraryItems!.length} activit{itineraryItems!.length > 1 ? "ies" : "y"} planned
              </p>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
          </button>
        );

      case "packing":
        return <SharedItemsSection tripId={tripId} />;

      case "travellers":
        return <TravellersSection tripId={tripId} myRole={myRole} />;

      default:
        return null;
    }
  };

  // Filter out sections that render null
  const visibleOrder = sectionOrder.filter((id) => {
    if (id === "bookings" || id === "flights") return false; // folded into "timeline"
    if (id === "itinerary" && !showItinerary) return false;
    return true;
  });

  return (
    <div className="animate-fade-in-card pb-16">
      {builderOpen && (
        <BuilderWrapper tripId={tripId} onClose={() => toggleBuilder(false)} onShare={onShareOpen} />
      )}

      <div className="px-4 md:max-w-[700px] md:mx-auto md:px-8 flex flex-col gap-3">

        {/* ─── REORDERABLE SECTIONS ─── */}
        <DndContext
          sensors={sensors}
          collisionDetection={rectIntersection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <SortableContext items={visibleOrder} strategy={verticalListSortingStrategy}>
            {visibleOrder.map((id) => {
              return (
                <SortableSection key={id} id={id} editMode={editMode}>
                  <div className="rx-fade-up" style={{ animationDelay: `${Math.min(visibleOrder.indexOf(id), 6) * 60}ms` }}>
                    {renderSection(id)}
                  </div>
                </SortableSection>
              );
            })}
          </SortableContext>

          <DragOverlay
            dropAnimation={{
              duration: 260,
              easing: "cubic-bezier(0.2, 0, 0, 1)",
            }}
            zIndex={60}
          >
            {activeId ? <DragPreview>{renderSection(activeId)}</DragPreview> : null}
          </DragOverlay>
        </DndContext>

        {/* Subtle inline Rearrange affordance — sits quietly below the cards */}
        {!editMode && (
          <button
            type="button"
            onClick={() => setEditMode(true)}
            aria-label="Rearrange dashboard"
            className="self-center mt-2 mb-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-muted-foreground/50 hover:text-foreground hover:bg-muted/50 transition-colors"
          >
            <ArrowUpDown className="h-3 w-3" strokeWidth={1.75} />
            Rearrange
          </button>
        )}
      </div>

      {/* Floating Done pill — only while editing, so users can confirm easily */}
      {editMode && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-40 animate-fade-in"
          style={{ bottom: `calc(env(safe-area-inset-bottom, 0px) + 84px)` }}
        >
          <button
            type="button"
            onClick={() => setEditMode(false)}
            aria-label="Done rearranging"
            className="flex items-center gap-2 rounded-full border border-border/60 bg-background/85 backdrop-blur-xl px-4 h-10 text-[13px] font-semibold text-primary shadow-[0_8px_28px_-6px_hsl(var(--primary)/0.35)] transition-all duration-300 ease-out"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
            Done
          </button>
        </div>
      )}

      {/* Quick add expense (dashboard shortcut) */}
      <input
        ref={quickScanInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0] ?? null;
          e.target.value = "";
          if (file) openQuickAdd(file);
        }}
      />
      {quickAddMounted && (
        <QuickAddExpense
          tripId={tripId}
          open={quickAddOpen}
          onOpenChange={(o) => { setQuickAddOpen(o); if (!o) setQuickReceipt(null); }}
          initialReceipt={quickReceipt}
          tripStartDate={startDate}
          tripEndDate={endDate}
        />
      )}

      {/* Concierge Panel — hidden behind CONCIERGE_ENABLED flag for launch */}
      {CONCIERGE_ENABLED && (
        <ConciergePanel
          tripId={tripId}
          open={conciergeOpen}
          onClose={() => setConciergeOpen(false)}
          destination={stops?.[0]?.destination || undefined}
          tripName={tripName}
          memberCount={memberCount ?? undefined}
          tripStartDate={startDate || undefined}
          tripEndDate={endDate || undefined}
        />
      )}
    </div>
  );
}

function fmtCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}
