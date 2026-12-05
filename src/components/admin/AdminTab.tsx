import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { trackEvent } from "@/lib/analytics";
import { friendlyErrorMessage } from "@/lib/supabaseErrors";
import { expectAffectedRows } from "@/lib/safeMutate";
import { ensureFreshSession } from "@/lib/sessionRefresh";
import { useState } from "react";
import { Copy, Loader2, Info, AlertTriangle, Pencil, Check, X, Flag, RotateCcw } from "lucide-react";
import { format } from "date-fns";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

import { MemberRow } from "./MemberRow";
import { DeleteTripDialog } from "./DeleteTripDialog";
import { TripDateEditor } from "@/components/trip/TripDateEditor";
import { useTripLifecycle, canEndTrip } from "@/hooks/useTripLifecycle";

interface AdminTabProps {
  tripId: string;
  myRole: string | undefined;
  tripName: string;
}

export function AdminTab({ tripId, myRole, tripName }: AdminTabProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isAdmin = myRole === "owner" || myRole === "admin";
  const isOwner = myRole === "owner";

  /* ── Members ───────────────────────────────── */
  const { data: members, isLoading: membersLoading } = useQuery({
    queryKey: ["members", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_members")
        .select("user_id, role, joined_at, attendance_status")
        .eq("trip_id", tripId)
        .order("joined_at");
      if (error) throw error;
      const userIds = (data || []).map((m) => m.user_id);
      const { data: profiles } = await supabase
        .rpc("get_public_profiles", { _user_ids: userIds });
      const profileMap = new Map((profiles || []).map((p) => [p.id, { name: p.display_name || "Member", avatar: p.avatar_url }]));
      return (data || []).map((m) => ({
        userId: m.user_id,
        displayName: profileMap.get(m.user_id)?.name || "Member",
        avatarUrl: profileMap.get(m.user_id)?.avatar || null,
        role: m.role,
        joinedAt: m.joined_at,
        attendanceStatus: (m as any).attendance_status ?? "pending",
      }));
    },
    enabled: !!user,
  });

  const roleAction = useMutation({
    mutationFn: async ({ targetUserId, newRole }: { targetUserId: string; newRole: string }) => {
      const { data, error } = await supabase.rpc("update_member_role", {
        _trip_id: tripId,
        _target_user_id: targetUserId,
        _new_role: newRole,
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["members", tripId] });
      toast.success("Role updated");
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Failed to update role")),
  });

  const removeMember = useMutation({
    mutationFn: async (targetUserId: string) => {
      const { data, error } = await supabase.rpc("remove_trip_member", {
        _trip_id: tripId,
        _target_user_id: targetUserId,
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["members", tripId] });
      qc.invalidateQueries({ queryKey: ["trip-members-count", tripId] });
      toast.success("Member removed");
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Failed to remove member")),
  });

  /* ── Trip settings (share permission) ──────── */
  const { data: trip } = useQuery({
    queryKey: ["trip", tripId],
    queryFn: async () => {
      const { data, error } = await supabase.from("trips").select("*").eq("id", tripId).single();
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  const sharePermission = (trip as any)?.share_permission ?? "all";
  // Prefer the user-chosen `trip_name` (PR #231); fall back to the legacy
  // name passed from the parent so this still works during the rollout.
  const displayedTripName = ((trip as any)?.trip_name as string | undefined) || tripName;
  const itinerarySubtitle = ((trip as any)?.itinerary_title as string | undefined) || null;

  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState("");
  const [datesOpen, setDatesOpen] = useState(false);
  const { updateDates, endTrip, reopenTrip } = useTripLifecycle(tripId);
  const tripStart = (trip?.tentative_start_date as string | null | undefined) ?? null;
  const tripEnd = (trip?.tentative_end_date as string | null | undefined) ?? null;
  const tripEndedAt = ((trip as { ended_at?: string | null } | undefined)?.ended_at) ?? null;
  const tripDateLabel = tripStart && tripEnd
    ? `${format(new Date(tripStart + "T00:00:00"), "d MMM")} – ${format(new Date(tripEnd + "T00:00:00"), "d MMM yyyy")}`
    : tripStart
    ? `From ${format(new Date(tripStart + "T00:00:00"), "d MMM yyyy")}`
    : "No dates yet";

  const updateTripName = useMutation({
    mutationFn: async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Trip name cannot be empty");
      // Mirror the user-chosen name to the legacy `name` column during the
      // PR #231 transition so unmigrated reads keep working.
      const { error } = await supabase
        .from("trips")
        .update({ trip_name: trimmed, name: trimmed } as any)
        .eq("id", tripId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trip", tripId] });
      qc.invalidateQueries({ queryKey: ["trips"] });
      toast.success("Trip name updated");
      setEditingName(false);
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Failed to update name")),
  });

  const updateSharePerm = useMutation({
    mutationFn: async (value: string) => {
      const { error } = await supabase
        .from("trips")
        .update({ share_permission: value } as any)
        .eq("id", tripId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trip", tripId] });
      toast.success("Setting updated");
    },
    onError: () => toast.error("Failed to update setting"),
  });

  /* ── Trip stats ────────────────────────────── */
  const { data: stats } = useQuery({
    queryKey: ["admin-stats", tripId],
    queryFn: async () => {
      const [items, attachments, expenses] = await Promise.all([
        supabase.from("itinerary_items").select("id", { count: "exact", head: true }).eq("trip_id", tripId),
        supabase.from("attachments").select("id", { count: "exact", head: true }).eq("trip_id", tripId),
        supabase.from("expenses").select("id", { count: "exact", head: true }).eq("trip_id", tripId),
      ]);
      return {
        itinerary: items.count ?? 0,
        attachments: attachments.count ?? 0,
        expenses: expenses.count ?? 0,
      };
    },
    enabled: !!user,
  });

  /* ── Danger zone actions ───────────────────── */
  const [dangerOpen, setDangerOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const leaveTrip = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("remove_trip_member", {
        _trip_id: tripId,
        _target_user_id: user!.id,
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
    },
    onSuccess: () => {
      toast.success("You left the trip");
      navigate("/app/trips");
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Failed to leave trip")),
  });

  const deleteTrip = useMutation({
    mutationFn: async () => {
      // Pre-flight refresh: on iOS PWA the AuthProvider's focus/pageshow
      // listener may not have fired yet (or the user clicked Delete before
      // the in-flight refresh completed). ensureFreshSession dedupes via the
      // inFlight promise — if a refresh is already running we await it; if
      // the JWT is fresh enough this is a single getSession() call.
      await ensureFreshSession();

      // .select() forces PostgREST to return the deleted rows. Without it an
      // RLS rejection silently returns `data: []` with `error: null` and the
      // UI falsely confirms the deletion. expectAffectedRows throws on the
      // empty case so onError fires and the user sees a real toast.
      expectAffectedRows(
        await supabase.from("trips").delete().eq("id", tripId).select("id"),
        "Trip could not be deleted. Please refresh and try again.",
      );
    },
    onSuccess: () => {
      trackEvent("trip_deleted", { trip_id: tripId }, user?.id);
      qc.setQueryData(["trips", user?.id], (current: Array<{ id: string }> | undefined) =>
        current?.filter((trip) => trip.id !== tripId)
      );
      qc.invalidateQueries({ queryKey: ["trips", user?.id] });
      qc.removeQueries({ queryKey: ["trip", tripId] });
      toast.success("Trip deleted");
      navigate("/app/trips", { replace: true });
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Failed to delete trip")),
  });

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied!");
    } catch {
      toast.error("Failed to copy");
    }
  };

  if (membersLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* ── Members ──────────────────────────────── */}
      <section>
        <h2 className="text-sm font-semibold text-foreground mb-2">Members</h2>
        <Card className="divide-y divide-border">
          {(members || []).map((m) => (
            <div key={m.userId} className="px-3">
              <MemberRow
                userId={m.userId}
                displayName={m.displayName}
                role={m.role}
                joinedAt={m.joinedAt}
                attendanceStatus={m.attendanceStatus}
                myRole={myRole}
                myUserId={user!.id}
                onPromote={(id) => roleAction.mutate({ targetUserId: id, newRole: "admin" })}
                onDemote={(id) => roleAction.mutate({ targetUserId: id, newRole: "member" })}
                onRemove={(id) => removeMember.mutate(id)}
              />
            </div>
          ))}
        </Card>
      </section>

      {/* ── Trip Settings ────────────────────────── */}
      {isAdmin && (
        <section>
          <h2 className="text-sm font-semibold text-foreground mb-2">Trip Settings</h2>
          <Card className="p-4 space-y-4">
            {/* Trip Name */}
            <div>
              <p className="text-sm font-medium mb-1">Trip name</p>
              {editingName ? (
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    value={nameValue}
                    onChange={(e) => setNameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") updateTripName.mutate(nameValue);
                      if (e.key === "Escape") setEditingName(false);
                    }}
                    className="flex-1 h-9 rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-[#0D9488]"
                    onClick={() => updateTripName.mutate(nameValue)}
                    disabled={updateTripName.isPending}
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground"
                    onClick={() => setEditingName(false)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate">{displayedTripName}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground"
                    onClick={() => { setNameValue(displayedTripName); setEditingName(true); }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>

            {/* Dates */}
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">Dates</p>
                <p className="text-sm text-muted-foreground truncate">{tripDateLabel}</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground"
                aria-label="Edit trip dates"
                onClick={() => setDatesOpen(true)}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            </div>

            {/* Trip status: end / reopen */}
            {trip && (tripEndedAt || canEndTrip(trip)) && (
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{tripEndedAt ? "Trip ended" : "Trip in progress"}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {tripEndedAt
                      ? `Ended ${format(new Date(tripEndedAt), "d MMM yyyy")}. Reopen if you're still travelling.`
                      : "End it when you're back to move it to past trips and settle up."}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 rounded-full px-3 text-[13px]"
                  disabled={endTrip.isPending || reopenTrip.isPending}
                  onClick={() => (tripEndedAt ? reopenTrip.mutate() : endTrip.mutate({ tentative_start_date: tripStart, tentative_end_date: tripEnd }))}
                >
                  {tripEndedAt ? <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> : <Flag className="mr-1.5 h-3.5 w-3.5" />}
                  {tripEndedAt ? "Reopen" : "End trip"}
                </Button>
              </div>
            )}

            {/* Share permission */}
            <div>
              <p className="text-sm font-medium">Who can generate share links?</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Controls who can create invite and share links
              </p>
            </div>
            <RadioGroup
              value={sharePermission}
              onValueChange={(v) => updateSharePerm.mutate(v)}
              className="gap-2"
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="all" id="share-all" />
                <Label htmlFor="share-all" className="text-sm">Anyone in the trip</Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="admin" id="share-admin" />
                <Label htmlFor="share-admin" className="text-sm">Admins and owner only</Label>
              </div>
            </RadioGroup>
          </Card>
        </section>
      )}

      {/* ── Trip Info ────────────────────────────── */}
      <section>
        <h2 className="text-sm font-semibold text-foreground mb-2">Trip Info</h2>
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Trip Code</p>
              <p className="text-sm font-mono">{(trip as any)?.trip_code ?? "-"}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => copyToClipboard((trip as any)?.trip_code || "")}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Created</p>
            <p className="text-sm">
              {trip?.created_at ? format(new Date(trip.created_at), "MMM d, yyyy") : "-"}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="text-center">
              <p className="text-lg font-semibold">{stats?.itinerary ?? "-"}</p>
              <p className="text-[11px] text-muted-foreground">Itinerary</p>
            </div>
            <div className="text-center">
              <p className="text-lg font-semibold">{stats?.attachments ?? "-"}</p>
              <p className="text-[11px] text-muted-foreground">Bookings</p>
            </div>
            <div className="text-center">
              <p className="text-lg font-semibold">{stats?.expenses ?? "-"}</p>
              <p className="text-[11px] text-muted-foreground">Expenses</p>
            </div>
          </div>
        </Card>
      </section>

      {/* ── Danger Zone ──────────────────────────── */}
      <section>
        <Collapsible open={dangerOpen} onOpenChange={setDangerOpen}>
          <CollapsibleTrigger className="flex items-center gap-2 text-sm font-semibold text-destructive mb-2 w-full">
            <AlertTriangle className="h-3.5 w-3.5" />
            Danger Zone
            <span className="text-xs font-normal text-muted-foreground ml-auto">
              {dangerOpen ? "collapse" : "expand"}
            </span>
          </CollapsibleTrigger>
          <CollapsibleContent>
             <Card className="border-destructive/40 p-4 space-y-3">
              {/* Leave trip - non-owners */}
              {!isOwner && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full border-destructive/40 text-destructive hover:bg-destructive/10"
                    onClick={() => setLeaveOpen(true)}
                  >
                    Leave this trip
                  </Button>
                  <Drawer open={leaveOpen} onOpenChange={setLeaveOpen}>
                    <DrawerContent>
                      <DrawerHeader className="text-center">
                        <DrawerTitle>Leave trip?</DrawerTitle>
                        <p className="text-[13px] text-muted-foreground mt-1">
                          You'll lose access to this trip's data. You can rejoin later if someone invites you.
                        </p>
                      </DrawerHeader>
                      <div className="px-4 pb-6 space-y-2.5">
                        <Button
                          className="w-full h-11 rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90 text-[14px] font-medium"
                          onClick={() => { setLeaveOpen(false); leaveTrip.mutate(); }}
                        >
                          {leaveTrip.isPending ? "Leaving…" : "Leave trip"}
                        </Button>
                        <Button
                          variant="outline"
                          className="w-full h-11 rounded-xl text-[14px] font-medium"
                          onClick={() => setLeaveOpen(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </DrawerContent>
                  </Drawer>
                </>
              )}

              {/* Delete trip - owner only */}
              {isOwner && (
                <DeleteTripDialog
                  tripName={displayedTripName}
                  onConfirm={() => deleteTrip.mutate()}
                  isPending={deleteTrip.isPending}
                />
              )}

              {!isOwner && !isAdmin && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Info className="h-3 w-3" />
                  Only admins and owners can manage trip settings
                </p>
              )}
            </Card>
          </CollapsibleContent>
        </Collapsible>
      </section>

      <TripDateEditor
        open={datesOpen}
        onOpenChange={setDatesOpen}
        startDate={tripStart}
        endDate={tripEnd}
        onSave={(start, end) => updateDates.mutate({ start, end }, { onSuccess: () => setDatesOpen(false) })}
        saving={updateDates.isPending}
      />
    </div>
  );
}
