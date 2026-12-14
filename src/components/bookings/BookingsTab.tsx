import { useState, useMemo, useEffect, useCallback } from "react";
import { useAttachments, type AttachmentRow } from "@/hooks/useAttachments";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { announceItineraryItems, fetchBookingItineraryItems, invalidateItineraryCaches } from "@/lib/bookingItinerary";
import { supabase } from "@/integrations/supabase/client";
import { AttachmentCard } from "./AttachmentCard";
import { ArrivalsSection } from "./ArrivalsSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRef } from "react";
import { Camera, Loader2, Search, Plane, Hotel, Compass, Car, Shield, ShieldAlert, HeartPulse, CreditCard, File, Sparkles, Upload, Plus, Lock, ChevronDown, ChevronRight, SlidersHorizontal, PenLine } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { RowIcon } from "@/components/ui/RowIcon";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { EntryRequirementsBlock, useUnhandledMandatoryCount } from "./EntryRequirementsBlock";
import { useMyEntryRequirements } from "@/hooks/useMyEntryRequirements";
import { isPassportDoc } from "@/lib/entryForms";
import { DATED_TYPES, orderBookings } from "@/lib/bookingOrder";

const FILTERS: { value: string; label: string; icon?: React.ElementType }[] = [
  { value: "all", label: "All" },
  { value: "mine", label: "Mine" },
  { value: "flight", label: "Flights", icon: Plane },
  { value: "hotel", label: "Hotels", icon: Hotel },
  { value: "activity", label: "Activities", icon: Compass },
  { value: "transport", label: "Transport", icon: Car },
  { value: "visa", label: "Visa & Entry", icon: Shield },
  { value: "insurance", label: "Insurance", icon: HeartPulse },
  { value: "payment", label: "Payments", icon: CreditCard },
  { value: "other", label: "Other", icon: File },
];

const SECTIONS: { type: string; label: string; icon: React.ElementType }[] = [
  { type: "flight", label: "Flights", icon: Plane },
  { type: "hotel", label: "Hotels", icon: Hotel },
  { type: "activity", label: "Activities", icon: Compass },
  { type: "transport", label: "Transport", icon: Car },
  { type: "visa", label: "Visa & Entry", icon: Shield },
  { type: "insurance", label: "Insurance", icon: HeartPulse },
  { type: "payment", label: "Payments", icon: CreditCard },
  { type: "other", label: "Other / Files", icon: File },
];

interface Props {
  tripId: string;
  myRole: string | undefined;
  newItemIds?: Set<string>;
}

function sortByOwnership(items: AttachmentRow[], userId: string | undefined) {
  return [...items].sort((a, b) => {
    const aIsMine = a.created_by === userId ? 0 : 1;
    const bIsMine = b.created_by === userId ? 0 : 1;
    if (aIsMine !== bIsMine) return aIsMine - bIsMine;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export function BookingsTab({ tripId, myRole, newItemIds }: Props) {
  const { user } = useAuth();
  const { query, uploadFile, addManual, deleteAttachment, updateNotes, updatePrivacy, updateType, getSignedUrl, extractingIds, fetchingIds, lastExtractedId, clearLastExtractedId } = useAttachments(tripId);
  const isMobile = useIsMobile();
  const [showPast, setShowPast] = useState<Set<string>>(new Set());

  // Fetch trip destination for flight direction inference
  const { data: tripDestination } = useQuery({
    queryKey: ["trip-destination", tripId],
    queryFn: async () => {
      // Try trips.destination first
      const { data: trip } = await supabase.from("trips").select("destination").eq("id", tripId).single();
      if (trip?.destination) return trip.destination;
      // Fallback to proposals
      const { data: proposals } = await supabase
        .from("trip_proposals")
        .select("destination")
        .eq("trip_id", tripId)
        .order("created_at", { ascending: true })
        .limit(1);
      return proposals?.[0]?.destination || null;
    },
    enabled: !!user,
  });
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualTitle, setManualTitle] = useState("");
  const [manualType, setManualType] = useState("other");
  const [manualNotes, setManualNotes] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [isPrivate, setIsPrivate] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);

  const ACCEPT_ALL = ".pdf,.jpg,.jpeg,.png,.webp";

  // Set when "Upload" is tapped on an entry requirement: the next picked
  // file is saved under that requirement's name.
  const pendingRequirementRef = useRef<string | null>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const requirement = pendingRequirementRef.current;
    pendingRequirementRef.current = null;
    if (file) {
      if (requirement) {
        // Entry documents carry passport details: private to the uploader.
        Object.defineProperty(file, "__isPrivate", { value: true });
        Object.defineProperty(file, "__title", { value: requirement });
        Object.defineProperty(file, "__type", { value: "visa" });
      } else {
        Object.defineProperty(file, "__isPrivate", { value: isPrivate });
      }
      uploadFile.mutate(file);
    }
    e.target.value = "";
  };

  const handleManualSubmit = () => {
    if (!manualTitle.trim()) return;
    addManual.mutate(
      { title: manualTitle.trim(), type: manualType, notes: manualNotes.trim() || undefined, is_private: isPrivate },
      {
        onSuccess: () => {
          setShowManualForm(false);
          setManualTitle("");
          setManualType("other");
          setManualNotes("");
          setIsPrivate(false);
        },
      }
    );
  };

  const openManualForm = (prefill?: { title?: string; type?: string; notes?: string }) => {
    setManualTitle(prefill?.title ?? "");
    setManualType(prefill?.type ?? "other");
    setManualNotes(prefill?.notes ?? "");
    setShowManualForm(true);
  };

  // "Upload" on an entry requirement: pick the file straight away. It is
  // saved as a private Visa & entry document named after the requirement,
  // which marks the requirement as handled.
  const openManualFormForRequirement = (requirementName: string) => {
    pendingRequirementRef.current = requirementName;
    galleryInputRef.current?.click();
  };

  // If the URL points at #visa-entry-section (e.g. tapped from the dashboard
  // "Entry & visa" card), scroll to it once the tab has rendered. Re-runs when
  // loading flips so the anchor exists before we scroll.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#visa-entry-section") return;
    if (query.isLoading) return;
    const t = window.setTimeout(() => {
      document
        .getElementById("visa-entry-section")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
    return () => window.clearTimeout(t);
  }, [query.isLoading]);

  const BOOKING_TYPES = [
    { value: "flight", label: "Flight" },
    { value: "hotel", label: "Hotel" },
    { value: "activity", label: "Activity" },
    { value: "transport", label: "Transport" },
    { value: "visa", label: "Visa & Entry" },
    { value: "insurance", label: "Insurance" },
    { value: "payment", label: "Payment" },
    { value: "other", label: "Other" },
  ];

  const isAdmin = myRole === "owner" || myRole === "admin";
  const allAttachments = query.data ?? [];
  const attachments = useMemo(() =>
    allAttachments.filter((a) => !a.is_private || a.created_by === user?.id),
    [allAttachments, user?.id],
  );

  // A booking with dates goes into the itinerary by itself (database
  // trigger). Once its details are read, say where it landed.
  const qc = useQueryClient();
  const navigate = useNavigate();
  useEffect(() => {
    if (!lastExtractedId) return;
    const id = lastExtractedId;
    clearLastExtractedId();
    invalidateItineraryCaches(qc, tripId);
    fetchBookingItineraryItems([id])
      .then((items) => announceItineraryItems(items, { tripId, navigate }))
      .catch(() => { /* the booking itself saved; the toast is a nicety */ });
  }, [lastExtractedId, clearLastExtractedId, qc, tripId, navigate]);

  const isSearching = search.trim().length > 0;
  const isGroupedView = filter === "all" && !isSearching;

  // ── AI entry-requirements awareness ──
  // These hooks must run on every render — keep them above any early return
  // so the hook order stays stable when the empty-state branch toggles.
  const uploadedReqNames = useMemo(() => {
    const set = new Set<string>();
    for (const a of attachments) {
      if (a.type === "visa" && a.title) set.add(a.title.toLowerCase());
    }
    return set;
  }, [attachments]);

  const { count: unhandledMandatoryCount, first: firstPendingDoc } = useUnhandledMandatoryCount(tripId, uploadedReqNames);

  // Entry documents shown in Visa & entry (the passport is in the header).
  const { query: entryReqQuery } = useMyEntryRequirements(tripId);
  const entryDocCount = (entryReqQuery.data?.documents_needed ?? []).filter((d) => !isPassportDoc(d)).length;

  const filtered = useMemo(() => {
    let list = attachments;
    if (filter === "mine") list = list.filter((a) => a.created_by === user?.id);
    else if (filter !== "all") list = list.filter((a) => a.type === filter);
    if (isSearching) {
      const q = search.toLowerCase();
      // Type label mapping for searching by category name
      const typeLabels: Record<string, string> = { flight: "flight flights", hotel: "hotel hotels", activity: "activity activities", transport: "transport", visa: "visa entry", insurance: "insurance", payment: "payment payments", other: "other files" };
      list = list.filter((a) => {
        const memberName = a.profiles?.display_name?.toLowerCase() || "";
        const ogTitle = a.og_title?.toLowerCase() || "";
        const ogDesc = a.og_description?.toLowerCase() || "";
        const typeLabel = typeLabels[a.type] || "";
        const bd = a.booking_data as Record<string, unknown> | null;
        const bdStr = bd ? [bd.provider, bd.departure, bd.destination, bd.booking_reference, bd.title, bd.notes]
          .filter(Boolean).map(String).join(" ").toLowerCase() : "";
        return (
          a.title.toLowerCase().includes(q) ||
          (a.notes && a.notes.toLowerCase().includes(q)) ||
          memberName.includes(q) ||
          ogTitle.includes(q) ||
          ogDesc.includes(q) ||
          typeLabel.includes(q) ||
          bdStr.includes(q)
        );
      });
    }
    const { current, past } = orderBookings(list);
    return [...current, ...past];
  }, [attachments, filter, search, isSearching, user?.id]);

  const groupedSections = useMemo(() => {
    if (!isGroupedView) return [];
    return SECTIONS.map((s) => {
      const items = attachments.filter((a) => a.type === s.type);
      if (!DATED_TYPES.has(s.type)) return { ...s, items: sortByOwnership(items, user?.id), past: [] as AttachmentRow[] };
      // Next one first; finished ones tucked away under "Past".
      const { current, past } = orderBookings(items);
      return { ...s, items: current, past };
    }).filter((s) => s.items.length + s.past.length > 0);
  }, [attachments, isGroupedView, user?.id]);

  const handleOpen = async (a: AttachmentRow) => {
    if (a.url) {
      window.open(a.url, "_blank");
    } else if (a.file_path) {
      try {
        const url = await getSignedUrl(a.file_path);
        window.open(url, "_blank");
      } catch (error) {
        console.warn("Couldn't open attachment", error);
      }
    }
  };

  const renderCard = (a: AttachmentRow) => (
    <AttachmentCard
      key={a.id}
      attachment={a}
      canDelete={isAdmin || a.created_by === user?.id}
      isMine={a.created_by === user?.id}
      isExtracting={extractingIds.has(a.id)}
      isFetching={fetchingIds.has(a.id)}
      isNew={newItemIds?.has(a.id)}
      onOpen={() => handleOpen(a)}
      onDelete={() => deleteAttachment.mutate(a)}
      onUploadPrompt={() => galleryInputRef.current?.click()}
      onUpdateNotes={(id, notes) => updateNotes.mutate({ id, notes })}
      onTogglePrivacy={(id, isPriv) => updatePrivacy.mutate({ id, is_private: isPriv })}
      onChangeType={(id, type) => updateType.mutate({ id, type })}
      getSignedUrl={getSignedUrl}
    />
  );

  /* ── Manual form modal ── */
  const manualFormContent = (
    <div className="space-y-4 p-4">
      <div className="space-y-1.5">
        <Label className="text-xs">Title *</Label>
        <Input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} placeholder="e.g. Bangkok Airbnb" />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Type</Label>
        <Select value={manualType} onValueChange={setManualType}>
          <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            {BOOKING_TYPES.map((t) => (
              <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Notes (optional)</Label>
        <Textarea value={manualNotes} onChange={(e) => setManualNotes(e.target.value)} rows={3} placeholder="Confirmation #, dates, details…" className="text-sm" />
      </div>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => setIsPrivate((p) => !p)}
              className={`w-full flex items-center gap-2.5 rounded-lg border px-3 py-2.5 transition-colors ${
                isPrivate
                  ? "border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-700"
                  : "hover:bg-muted/50"
              }`}
            >
              <Lock className={`h-3.5 w-3.5 shrink-0 ${isPrivate ? "text-amber-600" : "text-muted-foreground"}`} />
              <div className="flex-1 text-left">
                <p className={`text-[13px] font-medium ${isPrivate ? "text-amber-700 dark:text-amber-400" : ""}`}>
                  {isPrivate ? "Private. Only you can see this" : "Shared with the trip"}
                </p>
              </div>
              <div className={`h-5 w-9 rounded-full transition-colors flex items-center ${
                isPrivate ? "bg-amber-500 justify-end" : "bg-muted-foreground/20 justify-start"
              }`}>
                <div className="h-4 w-4 rounded-full bg-white shadow-sm mx-0.5" />
              </div>
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs max-w-[200px]">
            Private documents stay visible only to you. Other trip members will not see them.
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <Button onClick={handleManualSubmit} disabled={!manualTitle.trim() || addManual.isPending} className="w-full">
        {addManual.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
        Add Booking
      </Button>
    </div>
  );

  const manualFormModal = isMobile ? (
    <Drawer open={showManualForm} onOpenChange={setShowManualForm}>
      <DrawerContent>
        <DrawerHeader><DrawerTitle>Add Booking Manually</DrawerTitle></DrawerHeader>
        {manualFormContent}
      </DrawerContent>
    </Drawer>
  ) : (
    <Dialog open={showManualForm} onOpenChange={setShowManualForm}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Add Booking Manually</DialogTitle></DialogHeader>
        {manualFormContent}
      </DialogContent>
    </Dialog>
  );

  /* ── Upload bar ── */
  // Filter + search toggles; live in the compact action row once there are bookings.
  const toolButtons = (
    <>
            <button
              type="button"
              onClick={() => {
                setFiltersOpen((o) => !o);
                if (filtersOpen) setFilter("all");
              }}
              className={cn(
                "shrink-0 flex items-center justify-center h-9 w-9 rounded-full transition-colors",
                filtersOpen || filter !== "all"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
              aria-label="Filter bookings"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchOpen((o) => !o);
                if (!searchOpen) setTimeout(() => searchInputRef.current?.focus(), 100);
                if (searchOpen) setSearch("");
              }}
              className={cn(
                "shrink-0 flex items-center justify-center h-9 w-9 rounded-full transition-colors",
                searchOpen || isSearching
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
              aria-label="Search bookings"
            >
              <Search className="h-4 w-4" />
            </button>
    </>
  );

  const uploadBar = (
    <>
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
      <input ref={galleryInputRef} type="file" accept={ACCEPT_ALL} className="hidden" onChange={handleFile} />

      {uploadFile.isPending ? (
        <div className="rx-panel-in relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B3B38] via-[#0D5D57] to-[#0E7490] p-4 text-white shadow-lg">
          <div className="pointer-events-none absolute inset-x-0 h-10 rx-scan-laser">
            <div className="h-full w-full bg-gradient-to-b from-transparent via-[#5EEAD4]/25 to-transparent" />
          </div>
          <div className="relative flex items-center gap-3">
            <Sparkles className="h-6 w-6 shrink-0 animate-pulse" strokeWidth={1.75} aria-hidden />
            <div>
              <p className="text-[15px] font-semibold">Reading your booking…</p>
              <p className="text-[12px] text-white/75">Dates, times, references and who it's for</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAddSheetOpen(true)}
            className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0D9488] pl-3.5 pr-4 text-[14px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(13,148,136,0.8)] transition-transform hover:bg-[#0F766E] active:scale-[0.97]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.25} /> Add booking
          </button>
          {isPrivate && (
            <button
              type="button"
              onClick={() => setIsPrivate(false)}
              aria-label="Next upload is private. Tap to share it with the trip instead."
              className="flex h-8 items-center gap-1 rounded-full bg-amber-50 px-2.5 text-[12px] font-medium text-amber-700 ring-1 ring-inset ring-amber-500/20"
            >
              <Lock className="h-3 w-3" /> Private
            </button>
          )}
          <div className="flex-1" />
          <div className="flex items-center rounded-full border border-border bg-card p-0.5">
            {toolButtons}
          </div>
        </div>
      )}
    </>
  );

  const pickFile = (input: HTMLInputElement | null) => {
    // Open the picker inside the tap, then close the sheet (iOS needs the tap).
    input?.click();
    setAddSheetOpen(false);
  };

  const addOptions = (
    <div className="space-y-2 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] md:px-0 md:pb-0">
      <div className="overflow-hidden rounded-2xl border border-border bg-card divide-y divide-border">
        {[
          { icon: Upload, tone: "teal" as const, title: "Upload a confirmation", desc: "PDF, email screenshot or photo", onClick: () => pickFile(galleryInputRef.current) },
          { icon: Camera, tone: "teal" as const, title: "Take a photo", desc: "A printed ticket or booking", onClick: () => pickFile(cameraInputRef.current) },
          { icon: PenLine, tone: "slate" as const, title: "Type it in", desc: "No confirmation? Add the details yourself", onClick: () => { setAddSheetOpen(false); openManualForm(); } },
        ].map((o) => (
          <button
            key={o.title}
            type="button"
            onClick={o.onClick}
            className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40 active:bg-muted/60"
          >
            <RowIcon icon={o.icon} tone={o.tone} />
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-medium text-foreground">{o.title}</span>
              <span className="block text-[12px] text-muted-foreground">{o.desc}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50" />
          </button>
        ))}
      </div>
      <label className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
        <RowIcon icon={Lock} tone={isPrivate ? "amber" : "slate"} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium text-foreground">Only visible to me</span>
          <span className="block text-[12px] text-muted-foreground">For passports and other private documents</span>
        </span>
        <Switch checked={isPrivate} onCheckedChange={setIsPrivate} aria-label="Only visible to me" />
      </label>
    </div>
  );

  const addSheet = isMobile ? (
    <Drawer open={addSheetOpen} onOpenChange={setAddSheetOpen}>
      <DrawerContent>
        <DrawerHeader className="text-left">
          <DrawerTitle>Add a booking</DrawerTitle>
          <DrawerDescription>Junto reads the confirmation and fills in the details.</DrawerDescription>
        </DrawerHeader>
        {addOptions}
      </DrawerContent>
    </Drawer>
  ) : (
    <Dialog open={addSheetOpen} onOpenChange={setAddSheetOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add a booking</DialogTitle>
          <DialogDescription>Junto reads the confirmation and fills in the details.</DialogDescription>
        </DialogHeader>
        {addOptions}
      </DialogContent>
    </Dialog>
  );

  if (query.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Empty state — premium, AI-forward
  if (attachments.length === 0) {
    return (
      <div className="px-1 pt-6 pb-10 space-y-4">
        {/* Entry & visa block — always visible so the dashboard "Entry & visa"
            CTA actually lands on something useful, even before any uploads. */}
        <div id="visa-entry-section">
          <EntryRequirementsBlock
            tripId={tripId}
            onUploadForRequirement={openManualFormForRequirement}
            uploadedNames={uploadedReqNames}
          />
        </div>

        {/* Hero card */}
        <div className="relative overflow-hidden rounded-2xl border border-[#0D9488]/15 bg-gradient-to-br from-[#0D9488]/[0.06] via-background to-background p-6">
          {/* Soft glow */}
          <div className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-[#0D9488]/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-40 w-40 rounded-full bg-[#0D9488]/10 blur-3xl" />

          <div className="relative flex flex-col items-center text-center">
            {/* AI badge */}
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#0D9488]/25 bg-background/70 backdrop-blur px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#0D9488]">
              <Sparkles className="h-3 w-3" />
              Powered by Junto AI
            </div>

            <h2 className="mt-4 text-[22px] font-semibold tracking-tight text-foreground leading-tight">
              All your bookings,<br />
              <span className="text-[#0D9488]">instantly organised</span>
            </h2>
            <p className="mt-2 max-w-[280px] text-[13.5px] leading-relaxed text-muted-foreground">
              Snap or upload any confirmation. Flights, hotels, tours. Junto reads it and files it for the whole crew.
            </p>

            {/* Primary CTAs */}
            <div className="mt-5 grid w-full max-w-xs grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] py-3 text-[13.5px] font-semibold text-white shadow-[0_6px_20px_-6px_rgba(13,148,136,0.5)] transition-transform active:opacity-80"
              >
                <Camera className="h-4 w-4" />
                Snap photo
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#0D9488]/30 bg-background py-3 text-[13.5px] font-semibold text-[#0D9488] transition-colors hover:bg-[#0D9488]/[0.06] active:opacity-80"
              >
                <Upload className="h-4 w-4" />
                Upload file
              </button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground/80">PDF, JPG, PNG · screenshots work too</p>

            {/* Privacy toggle — available from the very first upload */}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setIsPrivate((p) => !p)}
                    className={cn(
                      "mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium transition-all",
                      isPrivate
                        ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 ring-1 ring-amber-300/50"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    )}
                  >
                    <Lock className="h-3 w-3" />
                    {isPrivate ? "Private upload" : "Shared with the crew"}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs max-w-[220px]">
                  {isPrivate
                    ? "Only you will see your next upload. Tap to share it with the trip instead."
                    : "Tap to keep your next upload private. Only you will see it."}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </div>

        {/* Benefit list */}
        <ul className="mt-6 space-y-2.5 px-2">
          {[
            { icon: Sparkles, title: "Pulls out the details for you", desc: "Dates, times, confirmation numbers and addresses." },
            { icon: Plane, title: "Smart arrivals timeline", desc: "Flights line up so the group knows who lands when." },
            { icon: Lock, title: "Private when you need it", desc: "Keep sensitive docs visible only to you." },
          ].map(({ icon: Icon, title, desc }) => (
            <li key={title} className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/50 p-3">
              <Icon className="h-5 w-5 text-[#0D9488] shrink-0" strokeWidth={1.75} aria-hidden />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-foreground leading-tight">{title}</p>
                <p className="mt-0.5 text-[12px] text-muted-foreground leading-snug">{desc}</p>
              </div>
            </li>
          ))}
        </ul>

        {/* Secondary manual CTA — visible but clearly secondary */}
        <div className="mt-6 flex flex-col items-center gap-1.5">
          <p className="text-[11.5px] uppercase tracking-[0.14em] text-muted-foreground/60">No confirmation handy?</p>
          <button
            type="button"
            onClick={openManualForm}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-4 py-2 text-[13px] font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-muted/50 active:opacity-80"
          >
            <Plus className="h-3.5 w-3.5" />
            Add booking manually
          </button>
        </div>

        {manualFormModal}
        <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
        <input ref={galleryInputRef} type="file" accept={ACCEPT_ALL} className="hidden" onChange={handleFile} />
      </div>
    );
  }

  // The banner opens Visa & entry (clearing filters, expanding the section)
  // and lands on the first thing to do, not just the section heading.
  const scrollToVisa = () => {
    setFilter("all");
    setSearch("");
    setCollapsedSections((prev) => {
      if (!prev.has("visa")) return prev;
      const next = new Set(prev);
      next.delete("visa");
      return next;
    });
    window.setTimeout(() => {
      const section = document.getElementById("visa-entry-section");
      const target = section?.querySelector<HTMLElement>('[data-entry-todo="first"]') ?? section;
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.add("entry-todo-flash");
      window.setTimeout(() => target.classList.remove("entry-todo-flash"), 1600);
    }, 80);
  };

  // Always-visible visa group when we have AI suggestions to render OR existing attachments.
  // The render below handles "no attachments yet" by injecting a synthetic empty section.
  const hasVisaItems = groupedSections.some((s) => s.type === "visa");
  const showSyntheticVisaGroup = isGroupedView && !hasVisaItems;

  const renderVisaGroupBody = (items: AttachmentRow[]) => (
    <div className="space-y-2 mt-1">
      <EntryRequirementsBlock
        tripId={tripId}
        onUploadForRequirement={openManualFormForRequirement}
        uploadedNames={uploadedReqNames}
      />
      {items.map(renderCard)}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Required entry documents nobody has added yet */}
      {unhandledMandatoryCount > 0 && (
        <button
          type="button"
          onClick={scrollToVisa}
          className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left shadow-[0_1px_8px_rgba(15,23,42,0.05)] transition-transform active:scale-[0.995]"
        >
          <RowIcon icon={ShieldAlert} tone="amber" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold text-foreground">
              {unhandledMandatoryCount === 1 && firstPendingDoc
                ? `To do: ${firstPendingDoc}`
                : `${unhandledMandatoryCount} things to do before you travel`}
            </span>
            <span className="block text-[12px] text-muted-foreground">
              {unhandledMandatoryCount === 1
                ? "Required to enter. See how to do it."
                : "Required to enter. See what you need."}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50" />
        </button>
      )}

      {uploadBar}
      {addSheet}
      {manualFormModal}

      {/* Arrivals section */}
      <ArrivalsSection attachments={attachments} tripDestination={tripDestination} />

      {/* Filter & search icons */}
      {attachments.length > 0 && (
        <div className="space-y-2">
          {filtersOpen && (
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {FILTERS.map((f) => {
                const FIcon = f.icon;
                return (
                  <button
                    key={f.value}
                    onClick={() => setFilter(f.value)}
                    className={`shrink-0 flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full transition-colors ${
                      filter === f.value
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    }`}
                  >
                    {FIcon && <FIcon className="h-3 w-3" />}
                    {f.label}
                  </button>
                );
              })}
            </div>
          )}
          {searchOpen && (
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                placeholder="Search by name, airline, city…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9"
              />
            </div>
          )}
        </div>
      )}

      {/* Grouped view — Airbnb-style subtle dividers */}
      {isGroupedView && (
        <div className="space-y-1">
          {groupedSections.map((section, idx) => {
            const isCollapsed = collapsedSections.has(section.type);
            const isVisa = section.type === "visa";
            return (
              <div key={section.type} id={isVisa ? "visa-entry-section" : undefined} className={idx > 0 ? "pt-4" : undefined}>
                <button
                  type="button"
                  onClick={() => setCollapsedSections((prev) => {
                    const next = new Set(prev);
                    if (next.has(section.type)) next.delete(section.type);
                    else next.add(section.type);
                    return next;
                  })}
                  className="flex items-center gap-2 py-1.5 px-0.5 w-full text-left"
                >
                  <span className="text-[15px] font-semibold tracking-tight text-foreground">{section.label}</span>
                  <span className="text-[13px] font-medium tabular-nums text-muted-foreground">
                    {isVisa ? section.items.length + entryDocCount : section.items.length + section.past.length}
                  </span>
                  <div className="flex-1" />
                  <ChevronDown className={cn(
                    "h-3.5 w-3.5 text-muted-foreground transition-transform duration-200",
                    isCollapsed && "-rotate-90"
                  )} />
                </button>
                <div className={cn(
                  "grid transition-all duration-200 ease-in-out",
                  isCollapsed ? "grid-rows-[0fr]" : "grid-rows-[1fr]"
                )}>
                  <div className="overflow-hidden">
                    {isVisa ? (
                      renderVisaGroupBody(section.items)
                    ) : (
                      <div className="space-y-2 mt-1">
                        {section.items.map(renderCard)}
                        {section.past.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => setShowPast((prev) => {
                                const next = new Set(prev);
                                if (next.has(section.type)) next.delete(section.type);
                                else next.add(section.type);
                                return next;
                              })}
                              className="flex w-full items-center gap-1.5 px-1 pt-2 pb-1 text-[13px] font-medium text-muted-foreground"
                            >
                              <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", showPast.has(section.type) && "rotate-90")} />
                              Past ({section.past.length})
                            </button>
                            {showPast.has(section.type) && (
                              <div className="space-y-2 opacity-80">{section.past.map(renderCard)}</div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Synthetic visa group when there are no visa attachments yet but
              we still want to surface AI-suggested entry requirements. */}
          {showSyntheticVisaGroup && (
            <div id="visa-entry-section">
              {groupedSections.length > 0 && <div className="pt-4" />}
              <div className="flex items-center gap-2 py-1.5 px-0.5">
                <span className="text-[15px] font-semibold tracking-tight text-foreground">Visa & entry</span>
                <span className="text-[13px] font-medium tabular-nums text-muted-foreground">{entryDocCount}</span>
              </div>
              {renderVisaGroupBody([])}
            </div>
          )}
        </div>
      )}

      {/* Flat list */}
      {!isGroupedView && (
        <div className="space-y-2">
          {filter === "visa" && (
            <div id="visa-entry-section">
              <EntryRequirementsBlock
                tripId={tripId}
                onUploadForRequirement={openManualFormForRequirement}
                uploadedNames={uploadedReqNames}
              />
            </div>
          )}
          {filtered.map(renderCard)}
          {filtered.length === 0 && attachments.length > 0 && filter !== "visa" && (
            <p className="text-center text-sm text-muted-foreground py-8">
              No results matching your filter
            </p>
          )}
        </div>
      )}
    </div>
  );
}
