import { useState, useEffect } from "react";
import { BookingVisual, bookingTitle, hasBookingVisual } from "./BookingVisual";
import { Plane, Hotel, Compass, Car, Shield, HeartPulse, Link2, File, Trash2, ExternalLink, MapPin, Calendar, Clock, Hash, Users, ChevronDown, Sparkles, Download, Maximize2, StickyNote, Pencil, Check, X, CreditCard, Info, WifiOff, Lock, MoreHorizontal, RefreshCw } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { format, parseISO, isValid, isBefore } from "date-fns";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/use-mobile";
import { saveDocument, getDocument, listCachedPaths } from "@/lib/offlineDocuments";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Drawer, DrawerClose, DrawerContent, DrawerDescription,
  DrawerFooter, DrawerHeader, DrawerTitle,
} from "@/components/ui/drawer";
import { RowIcon, bookingTone } from "@/components/ui/RowIcon";
import type { AttachmentRow } from "@/hooks/useAttachments";

const TYPE_ICONS: Record<string, React.ElementType> = {
  flight: Plane,
  hotel: Hotel,
  activity: Compass,
  transport: Car,
  visa: Shield,
  insurance: HeartPulse,
  payment: CreditCard,
  link: Link2,
  other: File,
};


const ALL_TYPES = [
  { value: "flight", label: "Flight" },
  { value: "hotel", label: "Hotel" },
  { value: "activity", label: "Activity" },
  { value: "transport", label: "Transport" },
  { value: "visa", label: "Visa & Entry" },
  { value: "insurance", label: "Insurance" },
  { value: "payment", label: "Payment" },
  { value: "other", label: "Other" },
];

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif)$/i;
const PDF_EXTENSION = /\.pdf$/i;

function cleanTitle(title: string): string {
  return title.replace(/^[a-f0-9-]{36,}-/, "");
}

function decodeHtml(html: string): string {
  const txt = document.createElement("textarea");
  txt.innerHTML = html;
  return txt.value;
}

interface Props {
  attachment: AttachmentRow;
  canDelete: boolean;
  isMine?: boolean;
  isExtracting?: boolean;
  isFetching?: boolean;
  isNew?: boolean;
  onOpen: () => void;
  onDelete: () => void;
  onUploadPrompt?: () => void;
  onUpdateNotes?: (id: string, notes: string) => void;
  onTogglePrivacy?: (id: string, isPrivate: boolean) => void;
  onChangeType?: (id: string, type: string) => void;
  getSignedUrl?: (filePath: string) => Promise<string>;
}

export function AttachmentCard({ attachment, canDelete, isMine, isExtracting, isFetching, isNew, onOpen, onDelete, onUploadPrompt, onUpdateNotes, onTogglePrivacy, onChangeType, getSignedUrl }: Props) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState(false);
  const [noteDraft, setNoteDraft] = useState(attachment.notes || "");
  const [offlineCached, setOfflineCached] = useState(false);
  const [savingOffline, setSavingOffline] = useState(false);
  const isMobile = useIsMobile();
  // Phones: the "⋯" actions open as a sheet from the bottom (a dropdown got
  // cut off at the screen edge, and its category submenu with it).
  const [actionsOpen, setActionsOpen] = useState(false);
  const [pickingType, setPickingType] = useState(false);

  useEffect(() => {
    if (!attachment.file_path) return;
    listCachedPaths().then((paths) => {
      setOfflineCached(paths.includes(attachment.file_path!));
    }).catch(() => {});
  }, [attachment.file_path]);

  const Icon = TYPE_ICONS[attachment.type] || File;
  const addedBy = attachment.profiles?.display_name || "Unknown";
  const timeAgo = formatDistanceToNow(new Date(attachment.created_at), { addSuffix: true });

  const rawTitle = attachment.og_title || cleanTitle(bookingTitle(attachment.title, attachment.booking_data as Record<string, unknown> | null));
  const displayTitle = decodeHtml(rawTitle);
  const rawDesc = attachment.og_description;
  const displayDesc = rawDesc ? decodeHtml(rawDesc) : null;
  const booking = attachment.booking_data as Record<string, unknown> | null;
  const isLinkWithNoData = attachment.type === "link" && !booking && !attachment.og_image_url && !isExtracting;

  const isImageFile = attachment.file_path && IMAGE_EXTENSIONS.test(attachment.file_path);
  const isPdfFile = attachment.file_path && PDF_EXTENSION.test(attachment.file_path);
  const hasFile = !!attachment.file_path;
  const hasUrl = !!attachment.url;
  const canOpen = hasFile || hasUrl;
  const bannerSrc = attachment.og_image_url || imageUrl;
  // Someone else's booking with no file or link offers this person nothing.
  // Hide the "⋯" button then: an empty menu showed as a thin white line.
  const canEdit = isMine || canDelete;
  const hasActions = canOpen || canEdit;

  useEffect(() => {
    if (!attachment.og_image_url && isImageFile && attachment.file_path && getSignedUrl) {
      getSignedUrl(attachment.file_path).then(setImageUrl).catch(() => {});
    }
  }, [attachment.og_image_url, isImageFile, attachment.file_path, getSignedUrl]);

  const handleConfirmDelete = () => {
    setConfirmOpen(false);
    onDelete();
  };

  const cacheAndServeBlob = async (filePath: string): Promise<string | null> => {
    const cached = await getDocument(filePath);
    if (cached) return URL.createObjectURL(cached);
    if (!getSignedUrl) return null;
    try {
      const url = await getSignedUrl(filePath);
      const res = await fetch(url);
      if (!res.ok) throw new Error("fetch failed");
      const blob = await res.blob();
      saveDocument(filePath, blob).then(() => setOfflineCached(true)).catch(() => {});
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  };

  const handleOpen = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (hasUrl) {
      window.open(attachment.url!, "_blank", "noopener");
    } else if (hasFile && attachment.file_path) {
      const tab = window.open("about:blank", "_blank");
      const blobUrl = await cacheAndServeBlob(attachment.file_path);
      if (blobUrl) {
        if (tab) tab.location.href = blobUrl;
        else window.location.href = blobUrl;
      } else {
        tab?.close();
        if (!navigator.onLine) toast.error("Save this document while online to access it offline");
      }
    }
  };

  const handleDownload = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const fileName = cleanTitle(attachment.title);
    setSavingOffline(true);
    try {
      let blob: Blob | null = null;
      if (attachment.file_path) blob = await getDocument(attachment.file_path);
      if (!blob && attachment.file_path && getSignedUrl) {
        const url = await getSignedUrl(attachment.file_path);
        const res = await fetch(url);
        if (!res.ok) throw new Error("Download failed");
        blob = await res.blob();
      }
      if (!blob && attachment.url) {
        window.open(attachment.url, "_blank", "noopener");
        return;
      }
      if (blob) {
        if (attachment.file_path) {
          await saveDocument(attachment.file_path, blob).catch(() => {});
          setOfflineCached(true);
        }
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(blobUrl);
        toast.success("Downloaded");
      }
    } catch {
      toast.error("Download failed");
    } finally {
      setSavingOffline(false);
    }
  };

  const handleSaveNotes = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUpdateNotes?.(attachment.id, noteDraft.trim());
    setEditingNotes(false);
  };

  const handleCancelNotes = (e: React.MouseEvent) => {
    e.stopPropagation();
    setNoteDraft(attachment.notes || "");
    setEditingNotes(false);
  };

  const compactBookingSummary = buildCompactSummary(attachment.type, booking);
  const showVisual = hasBookingVisual(attachment.type, booking);

  // Visa validity badge
  const visaBadge = (() => {
    if (attachment.type !== "visa" || !booking) return null;
    const expiry = booking.check_out || booking.expiry_date || booking.valid_until;
    if (!expiry || typeof expiry !== "string") {
      const passengerNames = Array.isArray(booking.passenger_names) ? booking.passenger_names.join(", ") : null;
      return passengerNames ? { text: passengerNames, expired: false } : null;
    }
    try {
      const d = parseISO(expiry);
      if (!isValid(d)) return null;
      const expired = isBefore(d, new Date());
      const passengerNames = Array.isArray(booking.passenger_names) ? booking.passenger_names.join(", ") : null;
      const dateStr = `Valid until ${format(d, "MMM yyyy")}`;
      return { text: passengerNames ? `${passengerNames} · ${dateStr}` : dateStr, expired };
    } catch { return null; }
  })();

  const confirmUI = isMobile ? (
    <Drawer open={confirmOpen} onOpenChange={setConfirmOpen}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Delete this item?</DrawerTitle>
          <DrawerDescription>"{displayTitle}" will be permanently removed.</DrawerDescription>
        </DrawerHeader>
        <DrawerFooter>
          <Button variant="destructive" onClick={handleConfirmDelete}>Delete</Button>
          <DrawerClose asChild><Button variant="outline">Cancel</Button></DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  ) : (
    <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this item?</AlertDialogTitle>
          <AlertDialogDescription>"{displayTitle}" will be permanently removed.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={handleConfirmDelete}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return (
    <>
      <div
        className={`overflow-hidden rounded-2xl border bg-card shadow-[0_1px_8px_rgba(15,23,42,0.05)] transition-all cursor-pointer active:scale-[0.995] ${isNew ? "animate-realtime-flash" : ""}`}
        onClick={() => setExpanded((p) => !p)}
      >
        {/* Compact row */}
        <div className="flex items-center gap-3 px-4 py-3.5">
          {/* Type icon */}
          <RowIcon icon={Icon} tone={bookingTone(attachment.type)} />

          {/* Content */}
          <div className="flex-1 min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5">
              {attachment.is_private && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400 px-1.5 py-0.5 rounded-full shrink-0">
                        <Lock className="h-2.5 w-2.5" />
                        Private
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="text-xs max-w-[180px]">
                      Only you can see this document
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
              <p className="font-medium text-[13px] leading-snug truncate flex-1">{displayTitle}</p>
            </div>

            {!expanded && !booking && displayDesc && (
              <p className="text-[11px] text-muted-foreground truncate">{displayDesc}</p>
            )}

            {!expanded && compactBookingSummary && !showVisual && (
              <p className="text-[11px] text-muted-foreground truncate">{compactBookingSummary}</p>
            )}

            {isFetching && (
              <p className="text-[11px] font-medium animate-pulse flex items-center gap-1 text-[#0D9488]">
                ✦ Fetching details…
              </p>
            )}

            {isExtracting && (
              <p className="text-[11px] font-medium animate-pulse flex items-center gap-1 text-[#0D9488]">
                <Sparkles className="h-3 w-3" /> Junto AI is reading this…
              </p>
            )}

            {!isExtracting && !isFetching && isLinkWithNoData && onUploadPrompt && (
              <button
                className="text-[11px] text-muted-foreground hover:text-foreground transition-colors text-left"
                onClick={(e) => { e.stopPropagation(); onUploadPrompt(); }}
              >
                Upload a screenshot to extract details
              </button>
            )}

            {/* Metadata line — show ownership clearly */}
            <div className="flex items-center gap-1.5 pt-0.5">
              {offlineCached && hasFile && (
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[10px] font-medium leading-none">
                  <WifiOff className="h-2.5 w-2.5" /> Offline
                </span>
              )}
              <span className="text-[11.5px] text-muted-foreground">
                {(() => {
                  // Lead with what the booking is (provider, travellers);
                  // who added it only matters when it wasn't you.
                  const provider = booking && typeof booking.provider === "string" ? booking.provider : null;
                  const pax = booking && Array.isArray(booking.passenger_names) ? booking.passenger_names.length : 0;
                  const direction = booking && attachment.type === "flight" && typeof booking.direction === "string"
                    ? (booking.direction === "return" ? "Return flight" : booking.direction === "outbound" ? "Outbound flight" : null)
                    : null;
                  const parts = [
                    direction && !displayTitle.toLowerCase().includes(direction.toLowerCase()) ? direction : null,
                    provider && !displayTitle.toLowerCase().includes(provider.toLowerCase()) ? provider : null,
                    pax > 1 ? `${pax} travellers` : null,
                    !isMine ? `added by ${addedBy}` : null,
                  ].filter(Boolean);
                  return parts.length > 0 ? parts.join(" · ") : `${isMine ? "You" : addedBy} · ${timeAgo}`;
                })()}
              </span>
            </div>
            {visaBadge && (
              <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full ${
                visaBadge.expired
                  ? "bg-red-50 text-red-600 dark:bg-red-950/30 dark:text-red-400"
                  : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
              }`}>
                <Shield className="h-2.5 w-2.5" />
                {visaBadge.text}
              </span>
            )}
          </div>

          {/* Chevron only */}
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground/50 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
        </div>

        {showVisual && (
          <div className="-mt-1.5 px-4 pb-3.5">
            <BookingVisual type={attachment.type} data={booking} />
          </div>
        )}

        {/* Expanded */}
        {expanded && (
          <div className="rx-reveal border-t px-4 pb-4 pt-3 space-y-3">
            {bannerSrc && (
              <div
                className="relative h-[140px] overflow-hidden rounded-lg cursor-pointer group"
                onClick={handleOpen}
              >
                <img src={bannerSrc} alt="" className="h-full w-full object-cover" />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                  <Maximize2 className="h-5 w-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </div>
            )}

            {isPdfFile && !bannerSrc && (
              <button
                type="button"
                className="w-full flex items-center gap-3 rounded-lg bg-muted/50 border border-border p-3 hover:bg-muted transition-colors"
                onClick={handleOpen}
              >
                <File className="h-8 w-8 text-red-500 shrink-0" />
                <div className="flex-1 min-w-0 text-left">
                  <p className="text-sm font-medium truncate">{cleanTitle(attachment.title)}</p>
                  <p className="text-xs text-muted-foreground">PDF document — tap to view</p>
                </div>
                <Maximize2 className="h-4 w-4 text-muted-foreground shrink-0" />
              </button>
            )}

            {hasFile && !isImageFile && !isPdfFile && (
              <button
                type="button"
                className="w-full flex items-center gap-3 rounded-lg bg-muted/50 border border-border p-3 hover:bg-muted transition-colors"
                onClick={handleOpen}
              >
                <File className="h-8 w-8 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0 text-left">
                  <p className="text-sm font-medium truncate">{cleanTitle(attachment.title)}</p>
                  <p className="text-xs text-muted-foreground">Tap to open file</p>
                </div>
                <Maximize2 className="h-4 w-4 text-muted-foreground shrink-0" />
              </button>
            )}

            {displayDesc && !booking && (
              <p className="text-[13px] text-muted-foreground line-clamp-3">{displayDesc}</p>
            )}

            {booking && <BookingDetails type={attachment.type} data={booking} />}

            {/* Notes */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <StickyNote className="h-3 w-3" />
                  Notes
                </div>
                {!editingNotes && (isMine || canDelete) && (
                  <button
                    type="button"
                    className="text-[11px] text-primary flex items-center gap-1 hover:underline"
                    onClick={(e) => { e.stopPropagation(); setEditingNotes(true); setNoteDraft(attachment.notes || ""); }}
                  >
                    <Pencil className="h-3 w-3" />
                    {attachment.notes ? "Edit" : "Add"}
                  </button>
                )}
              </div>

              {editingNotes ? (
                <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                  <Textarea
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    rows={3}
                    placeholder="Add notes, confirmation numbers, details…"
                    className="text-sm"
                    autoFocus
                  />
                  <div className="flex gap-2 justify-end">
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={handleCancelNotes}>
                      <X className="h-3 w-3 mr-1" /> Cancel
                    </Button>
                    <Button size="sm" className="h-7 text-xs" onClick={handleSaveNotes}>
                      <Check className="h-3 w-3 mr-1" /> Save
                    </Button>
                  </div>
                </div>
              ) : attachment.notes ? (
                <p className="text-[13px] text-foreground/80 whitespace-pre-wrap">{attachment.notes}</p>
              ) : (
                <p className="text-[12px] text-muted-foreground/60 italic">No notes yet</p>
              )}
            </div>

            {/* Overflow action bar */}
            {(canOpen || hasActions) && (
            <div className="flex items-center gap-2 pt-1">
              {canOpen && (
                <Button variant="outline" size="sm" className="flex-1 h-8 text-xs gap-1.5" onClick={handleOpen}>
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open
                </Button>
              )}
              {!hasActions ? null : isMobile ? (
                <>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    aria-label="More actions"
                    onClick={(e) => { e.stopPropagation(); setPickingType(false); setActionsOpen(true); }}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                  <Drawer open={actionsOpen} onOpenChange={(o) => { setActionsOpen(o); if (!o) setPickingType(false); }}>
                    <DrawerContent onClick={(e) => e.stopPropagation()}>
                      <DrawerHeader className="text-left">
                        <DrawerTitle className="truncate text-base">{pickingType ? "Change category" : rawTitle}</DrawerTitle>
                      </DrawerHeader>
                      <div
                        className="max-h-[60vh] overflow-y-auto px-2"
                        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 12px)" }}
                      >
                        {pickingType ? (
                          ALL_TYPES.filter((t) => t.value !== attachment.type).map((t) => {
                            const TIcon = TYPE_ICONS[t.value] || File;
                            return (
                              <SheetAction key={t.value} icon={TIcon} onClick={() => { setActionsOpen(false); onChangeType?.(attachment.id, t.value); }}>
                                {t.label}
                              </SheetAction>
                            );
                          })
                        ) : (
                          <>
                            {(hasFile || hasUrl) && (
                              <SheetAction icon={Download} disabled={savingOffline} onClick={() => { setActionsOpen(false); handleDownload(); }}>
                                {savingOffline ? "Saving…" : "Download"}
                              </SheetAction>
                            )}
                            {(isMine || canDelete) && (
                              <SheetAction icon={Pencil} onClick={() => { setActionsOpen(false); setEditingNotes(true); setNoteDraft(attachment.notes || ""); }}>
                                {attachment.notes ? "Edit notes" : "Add notes"}
                              </SheetAction>
                            )}
                            {isMine && onTogglePrivacy && (
                              <SheetAction icon={Lock} onClick={() => { setActionsOpen(false); onTogglePrivacy(attachment.id, !attachment.is_private); }}>
                                {attachment.is_private ? "Make shared" : "Make private"}
                              </SheetAction>
                            )}
                            {(isMine || canDelete) && onChangeType && (
                              <SheetAction icon={RefreshCw} onClick={() => setPickingType(true)}>
                                Change category
                              </SheetAction>
                            )}
                            {canDelete && (
                              <SheetAction icon={Trash2} destructive onClick={() => { setActionsOpen(false); setConfirmOpen(true); }}>
                                Delete
                              </SheetAction>
                            )}
                          </>
                        )}
                      </div>
                    </DrawerContent>
                  </Drawer>
                </>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                    {(hasFile || hasUrl) && (
                      <DropdownMenuItem onClick={() => handleDownload()} disabled={savingOffline}>
                        <Download className="h-4 w-4 mr-2" />
                        {savingOffline ? "Saving…" : "Download"}
                      </DropdownMenuItem>
                    )}
                    {(isMine || canDelete) && (
                      <DropdownMenuItem onClick={() => { setEditingNotes(true); setNoteDraft(attachment.notes || ""); }}>
                        <Pencil className="h-4 w-4 mr-2" />
                        {attachment.notes ? "Edit notes" : "Add notes"}
                      </DropdownMenuItem>
                    )}
                    {isMine && onTogglePrivacy && (
                      <DropdownMenuItem onClick={() => onTogglePrivacy(attachment.id, !attachment.is_private)}>
                        <Lock className="h-4 w-4 mr-2" />
                        {attachment.is_private ? "Make shared" : "Make private"}
                      </DropdownMenuItem>
                    )}
                    {(isMine || canDelete) && onChangeType && (
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                          <RefreshCw className="h-4 w-4 mr-2" />
                          Change category
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent>
                          {ALL_TYPES.filter(t => t.value !== attachment.type).map(t => {
                            const TIcon = TYPE_ICONS[t.value] || File;
                            return (
                              <DropdownMenuItem key={t.value} onClick={() => onChangeType(attachment.id, t.value)}>
                                <TIcon className="h-4 w-4 mr-2" />
                                {t.label}
                              </DropdownMenuItem>
                            );
                          })}
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                    )}
                    {canDelete && (
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setConfirmOpen(true)}>
                        <Trash2 className="h-4 w-4 mr-2" />
                        Delete
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            )}
          </div>
        )}
      </div>
      {canDelete && confirmUI}
    </>
  );
}

/* ---------- Helpers ---------- */

function SheetAction({ icon: Icon, children, onClick, destructive, disabled }: {
  icon: React.ElementType;
  children: React.ReactNode;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-3.5 text-left text-[15px] transition-colors active:bg-muted disabled:opacity-50 ${destructive ? "text-destructive" : "text-foreground"}`}
    >
      <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} />
      {children}
    </button>
  );
}

const PLATFORM_NAMES = ["booking.com", "agoda", "expedia", "hotels.com", "airbnb", "trip.com", "hostelworld"];
function isPlatformName(name: string): boolean {
  return PLATFORM_NAMES.some((p) => name.toLowerCase().includes(p));
}

function fmtDate(val: unknown): string | null {
  if (!val || typeof val !== "string") return null;
  try {
    const d = parseISO(val);
    return isValid(d) ? format(d, "MMM d, yyyy") : String(val);
  } catch {
    return String(val);
  }
}

function buildCompactSummary(type: string, data: Record<string, unknown> | null): string | null {
  if (!data) return null;
  const parts: string[] = [];
  if (type === "flight") {
    if (data.departure && data.destination) parts.push(`${data.departure} → ${data.destination}`);
    if (data.departure_time) parts.push(String(data.departure_time));
    if (data.booking_reference) parts.push(`Ref: ${data.booking_reference}`);
  } else if (type === "hotel") {
    if (data.destination) parts.push(String(data.destination));
    else if (data.provider && !isPlatformName(String(data.provider))) parts.push(String(data.provider));
    if (data.check_in) parts.push(`In: ${fmtDate(data.check_in)}`);
    if (data.check_out) parts.push(`Out: ${fmtDate(data.check_out)}`);
  } else if (type === "activity") {
    if (data.check_in && data.check_out) {
      parts.push(`${fmtDate(data.check_in)} – ${fmtDate(data.check_out)}`);
    } else if (data.check_in) {
      parts.push(fmtDate(data.check_in) || String(data.check_in));
    }
    if (data.booking_reference) parts.push(`Ref: ${data.booking_reference}`);
  }
  if (data.total_price) parts.push(String(data.total_price));
  return parts.length > 0 ? parts.join(" · ") : null;
}

function BookingDetails({ type, data }: { type: string; data: Record<string, unknown> }) {
  const items: { icon: React.ElementType; text: string }[] = [];

  if (type === "flight") {
    if (data.departure && data.destination) items.push({ icon: Plane, text: `${data.departure} → ${data.destination}` });
    if (data.departure_time || data.arrival_time) {
      const parts = [data.departure_time, data.arrival_time].filter(Boolean).join(" – ");
      items.push({ icon: Clock, text: parts });
    }
    if (data.booking_reference) items.push({ icon: Hash, text: `Ref: ${data.booking_reference}` });
    if (Array.isArray(data.passenger_names) && data.passenger_names.length > 0) {
      items.push({ icon: Users, text: data.passenger_names.join(", ") });
    }
  } else if (type === "hotel") {
    if (data.destination) {
      items.push({ icon: MapPin, text: String(data.destination) });
    } else {
      const provider = data.provider ? String(data.provider) : null;
      if (provider && !isPlatformName(provider)) items.push({ icon: MapPin, text: provider });
    }
    if (data.check_in || data.check_out) {
      const parts = [data.check_in && `In: ${fmtDate(data.check_in)}`, data.check_out && `Out: ${fmtDate(data.check_out)}`].filter(Boolean).join(" · ");
      items.push({ icon: Calendar, text: parts });
    }
    if (data.booking_reference) items.push({ icon: Hash, text: `Ref: ${data.booking_reference}` });
  } else if (type === "activity") {
    if (data.provider) items.push({ icon: MapPin, text: String(data.provider) });
    if (data.destination && !data.provider) items.push({ icon: MapPin, text: String(data.destination) });
    if (data.check_in && data.check_out) {
      items.push({ icon: Calendar, text: `${fmtDate(data.check_in)} – ${fmtDate(data.check_out)}` });
    } else if (data.check_in) {
      const text = data.departure_time ? `${fmtDate(data.check_in)} at ${data.departure_time}` : (fmtDate(data.check_in) || String(data.check_in));
      items.push({ icon: Calendar, text });
    }
    if (data.booking_reference) items.push({ icon: Hash, text: `Ref: ${data.booking_reference}` });
    if (Array.isArray(data.passenger_names) && data.passenger_names.length > 0) {
      items.push({ icon: Users, text: data.passenger_names.join(", ") });
    }
  }

  if (data.total_price) items.push({ icon: CreditCard, text: String(data.total_price) });
  if (items.length === 0) return null;

  const notesText = data.notes ? String(data.notes) : null;

  return (
    <div className="space-y-1.5">
      {items.map((item, i) => {
        const ItemIcon = item.icon;
        return (
          <div key={i} className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <ItemIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{item.text}</span>
          </div>
        );
      })}
      {notesText && (
        <div className="flex gap-2 text-[12px] text-muted-foreground/80 pt-0.5">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span className="line-clamp-3 whitespace-pre-wrap">{notesText}</span>
        </div>
      )}
    </div>
  );
}
