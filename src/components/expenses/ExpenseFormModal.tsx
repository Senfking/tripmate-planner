import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from "react";
import { trackEvent } from "@/lib/analytics";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuth } from "@/contexts/AuthContext";
import { MemberProfile, ExpenseRow } from "@/hooks/useExpenses";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyPicker } from "./CurrencyPicker";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, WifiOff, Link2, Utensils, Car, Hotel, Ticket, ShoppingBag, Receipt as ReceiptIcon, ArrowLeftRight, Check, ChevronDown, Minus, Plus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatCurrency } from "@/lib/settlementCalc";
import { prepareReceipt, scanErrorMessage, ReceiptFileError } from "@/lib/receiptImage";
import { cn } from "@/lib/utils";
import { format, parse, subDays } from "date-fns";
import { parseScannedTravel, type ScannedTravel } from "@/lib/scannedTravel";
import { supabase } from "@/integrations/supabase/client";
import { normalizeScannedLineItems, sumLineItemTotals } from "@/lib/expenseLineItems";
import { toast } from "sonner";
import { ItemSplitPanel, computeItemSplits, type LineItem } from "./ItemSplitPanel";
import { ReceiptScanPanel, type ScanState } from "./ReceiptScanPanel";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { isTransientError } from "@/lib/expenseOutbox";

const CATEGORIES = [
  { value: "food", label: "Food", icon: Utensils },
  { value: "transport", label: "Transport", icon: Car },
  { value: "accommodation", label: "Stay", icon: Hotel },
  { value: "activities", label: "Activities", icon: Ticket },
  { value: "shopping", label: "Shopping", icon: ShoppingBag },
  { value: "other", label: "Other", icon: ReceiptIcon },
  { value: "settlement", label: "Settlement", icon: ArrowLeftRight },
];

const SPLIT_MODES = [
  { value: "equal", label: "Equal" },
  { value: "shares", label: "Shares" },
  { value: "percent", label: "%" },
  { value: "custom", label: "Amounts" },
] as const;

/** Distribute `total` by weights, rounded to cents; rounding remainder goes to the first person. */
function splitByWeights(total: number, ids: string[], weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return ids.map((user_id) => ({ user_id, share_amount: 0 }));
  const raw = weights.map((w) => Math.floor(((total * w) / sum) * 100) / 100);
  const remainder = Math.round((total - raw.reduce((a, b) => a + b, 0)) * 100) / 100;
  return ids.map((user_id, i) => ({ user_id, share_amount: Math.round((raw[i] + (i === 0 ? remainder : 0)) * 100) / 100 }));
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

/** First name, or the full name when two members share a first name. */
function shortName(m: MemberProfile, all: MemberProfile[]) {
  const f = firstName(m.displayName);
  return all.some((o) => o.userId !== m.userId && firstName(o.displayName) === f) ? m.displayName : f;
}

/** "1234.5" -> "1,234.5" (keeps a trailing "." while typing). */
function formatAmountInput(raw: string) {
  if (!raw) return "";
  const [int, dec] = raw.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return dec !== undefined ? `${grouped}.${dec}` : grouped;
}


interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  /** Trip dates (YYYY-MM-DD) help the scanner resolve year-less receipt dates. */
  tripStartDate?: string | null;
  tripEndDate?: string | null;
  /** Receipt captured before opening; scanned automatically on open. */
  initialReceipt?: File | null;
  members: MemberProfile[];
  settlementCurrency: string;
  itineraryItems: { id: string; title: string; day_date: string }[];
  usedCurrencies?: string[];
  editingExpense?: ExpenseRow | null;
  editingSplits?: { user_id: string; share_amount: number }[];
  onSave: (data: {
    id?: string;
    title: string;
    amount: number;
    currency: string;
    category: string;
    incurred_on: string;
    payer_id: string;
    notes?: string;
    itinerary_item_id?: string | null;
    /** New expenses only: the receipt photo, uploaded with the expense (later, if offline). */
    receipt_file?: File | null;
    split_type: "equal" | "custom" | "byItem";
    splits: { user_id: string; share_amount: number }[];
    lineItems?: { name: string; quantity: number; unit_price: number | null; total_price: number; is_shared?: boolean }[];
    /** New expenses from a scanned ticket: saved as bookings after the expense. */
    travel?: ScannedTravel[];
    itemAssignments?: Record<number, Set<string>>;
    quantityAssignments?: Record<number, Record<string, number>>;
  }) => Promise<void> | void;
}

interface ExpenseFormDraft {
  savedAt: number;
  title: string;
  amount: string;
  currency: string;
  category: string;
  incurredOn: string;
  payerId: string;
  notes: string;
  itineraryItemId: string;
  splitMode: "equal" | "custom" | "percent" | "shares" | "byItem";
  selectedMembers: string[];
  customAmounts: Record<string, string>;
  settlementDismissed: boolean;
  titleManuallySet: boolean;
  scannedLineItems: LineItem[];
  itemAssignments: Record<number, string[]>;
  quantityAssignments: Record<number, Record<string, number>>;
}

const DRAFT_TTL_MS = 10 * 60 * 1000;

export function ExpenseFormModal({
  open, onOpenChange, tripId, tripStartDate, tripEndDate, initialReceipt, members, settlementCurrency,
  itineraryItems, usedCurrencies = [], editingExpense, editingSplits, onSave,
}: Props) {
  const isMobile = useIsMobile();
  // A prefill (itinerary cost, legacy scan) passes an expense with an empty
  // id: show it as a new expense, not "Edit Expense".
  const isEditing = !!editingExpense?.id;
  const { user } = useAuth();

  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(settlementCurrency);
  const [category, setCategory] = useState("other");
  const [incurredOn, setIncurredOn] = useState(format(new Date(), "yyyy-MM-dd"));
  const [dateOpen, setDateOpen] = useState(false);
  const inlineDateRef = useRef<HTMLDivElement>(null);
  const [payerId, setPayerId] = useState(user?.id || "");
  const [notes, setNotes] = useState("");
  const [itineraryItemId, setItineraryItemId] = useState<string>("none");
  const [splitMode, setSplitMode] = useState<"equal" | "custom" | "percent" | "shares" | "byItem">("equal");
  const [selectedMembers, setSelectedMembers] = useState<Set<string>>(new Set());
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [settlementDismissed, setSettlementDismissed] = useState(false);
  const [titleManuallySet, setTitleManuallySet] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scannedLineItems, setScannedLineItems] = useState<LineItem[]>([]);
  /** Flight legs, stays or events read off a scanned ticket. */
  const [scannedTravel, setScannedTravel] = useState<ScannedTravel[]>([]);
  const [itemAssignments, setItemAssignments] = useState<Record<number, Set<string>>>({});
  const [quantityAssignments, setQuantityAssignments] = useState<Record<number, Record<string, number>>>({});
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  // Photo kept without being read: no signal for the scan. It is saved with
  // the expense and uploads when the connection is back.
  const [receiptUnread, setReceiptUnread] = useState(false);
  const isOnline = useOnlineStatus();
  // Bumped after a successful scan; keys the "just filled" glow on fields.
  const [filledPulse, setFilledPulse] = useState(0);
  const countUpRef = useRef<number | null>(null);
  // While a scanned amount counts up, the field holds an in-between number:
  // saving then would store (and split) the wrong amount.
  const [countingUp, setCountingUp] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);

  // Auto-grow the notes textarea
  const autoGrowNotes = useCallback(() => {
    const el = notesRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    }
  }, []);

  useEffect(() => {
    autoGrowNotes();
  }, [notes, autoGrowNotes]);

  // Default selection covers everyone who hasn't explicitly opted out. Members
  // whose attendance is still "pending" (the default for newly invited
  // people) need to be included or the equal-split form pre-checks only the
  // one or two members who happen to have RSVP'd.
  const defaultSelectedMemberIds = useMemo(
    () => members
      .filter((member) => member.attendanceStatus !== "not_going")
      .map((member) => member.userId),
    [members],
  );

  const draftKey = useMemo(() => `expense-form-draft:${tripId}`, [tripId]);

  const getPreferredPayerId = useCallback((candidate?: string) => {
    if (candidate && members.some((member) => member.userId === candidate)) {
      return candidate;
    }

    return members.find((member) => member.userId === user?.id)?.userId
      ?? defaultSelectedMemberIds[0]
      ?? members[0]?.userId
      ?? user?.id
      ?? "";
  }, [defaultSelectedMemberIds, members, user?.id]);

  const clearDraft = useCallback(() => {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // ignore storage issues
    }
  }, [draftKey]);

  const resetNewExpenseForm = useCallback(() => {
    setTitle("");
    setAmount("");
    setCurrency(settlementCurrency);
    setCategory("other");
    setIncurredOn(format(new Date(), "yyyy-MM-dd"));
    setPayerId(getPreferredPayerId());
    setNotes("");
    setItineraryItemId("none");
    setSplitMode("equal");
    setSelectedMembers(new Set(defaultSelectedMemberIds));
    setCustomAmounts({});
    setSettlementDismissed(false);
    setTitleManuallySet(false);
    setScannedLineItems([]);
    setScannedTravel([]);
    setItemAssignments({});
    setQuantityAssignments({});
    setReceiptFile(null);
    setReceiptPreview(null);
    setScanSummary(null);
    setScanError(null);
    setReceiptUnread(false);
    setShowMore(false);
  }, [defaultSelectedMemberIds, getPreferredPayerId, settlementCurrency]);

  const readDraft = useCallback(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as ExpenseFormDraft;
      if (!parsed?.savedAt || Date.now() - parsed.savedAt > DRAFT_TTL_MS) {
        localStorage.removeItem(draftKey);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }, [draftKey]);

  const applyDraft = useCallback((draft: ExpenseFormDraft) => {
    const nextSelectedMembers = new Set(
      (draft.selectedMembers || []).filter((userId) => members.some((member) => member.userId === userId)),
    );
    const finalSelectedMembers = nextSelectedMembers.size > 0
      ? nextSelectedMembers
      : new Set(defaultSelectedMemberIds);

    setTitle(draft.title || "");
    setAmount(draft.amount || "");
    setCurrency(draft.currency || settlementCurrency);
    setCategory(draft.category || "other");
    setIncurredOn(draft.incurredOn || format(new Date(), "yyyy-MM-dd"));
    setPayerId(getPreferredPayerId(draft.payerId));
    setNotes(draft.notes || "");
    setItineraryItemId(draft.itineraryItemId || "none");
    setSplitMode(draft.splitMode || "equal");
    setSelectedMembers(finalSelectedMembers);
    setCustomAmounts(draft.customAmounts || {});
    setSettlementDismissed(Boolean(draft.settlementDismissed));
    setTitleManuallySet(Boolean(draft.titleManuallySet));
    setScannedLineItems(normalizeScannedLineItems(draft.scannedLineItems, Number(draft.amount) || 0) as LineItem[]);
    setItemAssignments(
      Object.fromEntries(
        Object.entries(draft.itemAssignments || {}).map(([key, value]) => [
          Number(key),
          new Set((value || []).filter((userId) => finalSelectedMembers.has(userId))),
        ]),
      ),
    );
    setQuantityAssignments(draft.quantityAssignments || {});
  }, [defaultSelectedMemberIds, getPreferredPayerId, members, normalizeScannedLineItems, settlementCurrency]);

  // Load an expense into the form once per opening. The parent passes a new
  // `editingSplits` array (and a new expense object after any refetch) on
  // every render; re-running this then wiped the user's changes, so split
  // edits never stuck. Re-load only when another expense is opened, or when
  // its splits arrive after the form opened.
  const loadedEditKey = useRef<string | null>(null);
  useEffect(() => {
    if (!open) loadedEditKey.current = null;
  }, [open]);

  useEffect(() => {
    if (open) {
      if (editingExpense) {
        const editKey = `${editingExpense.id}:${editingSplits && editingSplits.length > 0 ? "splits" : "none"}`;
        if (loadedEditKey.current === editKey) return;
        loadedEditKey.current = editKey;
        clearDraft();
        setSettlementDismissed(false);
        setTitle(editingExpense.title);
        setAmount(String(editingExpense.amount));
        setCurrency(editingExpense.currency);
        setCategory(editingExpense.category || "other");
        setIncurredOn(editingExpense.incurred_on);
        setPayerId(editingExpense.payer_id);
        setNotes(editingExpense.notes || "");
        setItineraryItemId(editingExpense.itinerary_item_id || "none");
        setTitleManuallySet(true);
        setScannedLineItems([]);
        setScannedTravel([]);
        setItemAssignments({});
        setQuantityAssignments({});
        setReceiptFile(null);
        // Read split_type straight off the column instead of inferring
        // from the splits' shape. Inference disagreed with the inline
        // header in edge cases (byItem expenses with one non-zero
        // claimant looked like 'equal'); both surfaces now read the same
        // value.
        const persistedType: "equal" | "custom" | "byItem" = (editingExpense.split_type ?? "equal") as "equal" | "custom" | "byItem";
        setSplitMode(persistedType);

        if (persistedType === "equal") {
          // Keep the people who are actually in the split (e.g. "I paid,
          // Sam owes all of it" is an equal split between Sam alone).
          // split_type is read from the column, so a byItem expense never
          // lands here. Fall back to everyone only when there are no splits.
          const inSplit = (editingSplits ?? []).filter((s) => s.share_amount > 0).map((s) => s.user_id);
          setSelectedMembers(new Set(inSplit.length > 0 ? inSplit : defaultSelectedMemberIds));
          setCustomAmounts({});
        } else if (persistedType === "custom" && editingSplits) {
          setSelectedMembers(new Set(editingSplits.map((s) => s.user_id)));
          setCustomAmounts(Object.fromEntries(editingSplits.map((s) => [s.user_id, String(s.share_amount)])));
        } else if (persistedType === "byItem" && editingSplits) {
          // Keep whoever currently has shares; the form doesn't let users
          // re-edit line items here (those live on the inline card), but
          // they can switch to equal/custom which broadens correctly.
          setSelectedMembers(new Set(editingSplits.map((s) => s.user_id)));
          setCustomAmounts({});
        }
      } else {
        const draft = readDraft();
        if (draft) {
          applyDraft(draft);
        } else {
          resetNewExpenseForm();
        }
      }
    }
  }, [applyDraft, clearDraft, editingExpense, editingSplits, open, readDraft, resetNewExpenseForm]);

  useEffect(() => {
    if (!open || editingExpense) return;

    const hasDraftContent = Boolean(
      title.trim()
      || amount
      || notes.trim()
      || scannedLineItems.length > 0
      || splitMode !== "equal"
      || Object.keys(customAmounts).length > 0
      || receiptFile,
    );

    if (!hasDraftContent) {
      clearDraft();
      return;
    }

    const draft: ExpenseFormDraft = {
      savedAt: Date.now(),
      title,
      amount,
      currency,
      category,
      incurredOn,
      payerId,
      notes,
      itineraryItemId,
      splitMode,
      selectedMembers: Array.from(selectedMembers),
      customAmounts,
      settlementDismissed,
      titleManuallySet,
      scannedLineItems,
      itemAssignments: Object.fromEntries(
        Object.entries(itemAssignments).map(([key, value]) => [Number(key), Array.from(value)]),
      ),
      quantityAssignments,
    };

    try {
      localStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      // ignore storage issues
    }
  }, [amount, category, clearDraft, currency, draftKey, editingExpense, incurredOn, itemAssignments, itineraryItemId, notes, open, payerId, quantityAssignments, receiptFile, scannedLineItems, selectedMembers, settlementDismissed, splitMode, title, titleManuallySet, customAmounts]);

  const parsedAmount = parseFloat(amount) || 0;

  const computedSplits = useMemo(() => {
    const selected = Array.from(selectedMembers);
    if (selected.length === 0) return [];

    if (splitMode === "byItem") {
      // Editing an existing byItem expense without re-scanning a receipt:
      // preserve the persisted splits verbatim instead of recomputing from
      // an empty line-item set (which would zero everyone's share).
      if (scannedLineItems.length === 0 && editingSplits) {
        return editingSplits.map((s) => ({ user_id: s.user_id, share_amount: s.share_amount }));
      }
      return computeItemSplits(scannedLineItems, itemAssignments, selected, parsedAmount, quantityAssignments);
    }

    if (splitMode === "custom") {
      return selected.map((uid) => ({
        user_id: uid,
        share_amount: parseFloat(customAmounts[uid] || "0") || 0,
      }));
    }

    if (splitMode === "percent") {
      const pcts = selected.map((uid) => parseFloat(customAmounts[uid] || "0") || 0);
      const pctSum = pcts.reduce((a, b) => a + b, 0);
      // At exactly 100% distribute by weight so cents add up to the total.
      if (Math.abs(pctSum - 100) < 0.01) return splitByWeights(parsedAmount, selected, pcts);
      return selected.map((uid, i) => ({ user_id: uid, share_amount: Math.round(parsedAmount * pcts[i]) / 100 }));
    }

    if (splitMode === "shares") {
      const weights = selected.map((uid) => Math.max(0, parseFloat(customAmounts[uid] ?? "1") || 0));
      return splitByWeights(parsedAmount, selected, weights);
    }

    // Equal split
    const base = Math.floor((parsedAmount / selected.length) * 100) / 100;
    const remainder = Math.round((parsedAmount - base * selected.length) * 100) / 100;
    return selected.map((uid, i) => ({
      user_id: uid,
      share_amount: i === 0 ? base + remainder : base,
    }));
  }, [selectedMembers, splitMode, parsedAmount, customAmounts, scannedLineItems, itemAssignments, quantityAssignments, editingSplits]);

  const customSum = splitMode === "custom"
    ? computedSplits.reduce((s, c) => s + c.share_amount, 0)
    : splitMode === "percent"
    ? (() => {
        const totalPct = Array.from(selectedMembers).reduce((s, uid) => s + (parseFloat(customAmounts[uid] || "0") || 0), 0);
        return totalPct;
      })()
    : parsedAmount;
  const hasNegativeSplit = computedSplits.some((s) => s.share_amount < 0);
  const totalShares = splitMode === "shares"
    ? Array.from(selectedMembers).reduce((sum, uid) => sum + Math.max(0, parseFloat(customAmounts[uid] ?? "1") || 0), 0)
    : 0;
  const customValid = !hasNegativeSplit && (
    splitMode === "equal"
    || splitMode === "byItem"
    || (splitMode === "shares" && totalShares > 0)
    || (splitMode === "custom" && Math.abs(customSum - parsedAmount) < 0.01)
    || (splitMode === "percent" && Math.abs(customSum - 100) < 0.01)
  );

  // Keep payerId valid as auth and member data load in asynchronously.
  useEffect(() => {
    if (!open || members.length === 0) return;
    const nextPayerId = getPreferredPayerId(payerId);
    if (nextPayerId && nextPayerId !== payerId) {
      setPayerId(nextPayerId);
    }
  }, [getPreferredPayerId, members.length, open, payerId]);

  const hasValidPayer = members.some((member) => member.userId === payerId);
  const canSubmit = title.trim() && parsedAmount > 0 && hasValidPayer && selectedMembers.size > 0 && customValid && !countingUp;

  // Exactly one person on the split: "X paid, it was for Y" (or a personal expense).
  const soleRecipientId = selectedMembers.size === 1 ? Array.from(selectedMembers)[0] : null;
  const soleRecipientName = useMemo(
    () => (soleRecipientId ? members.find((m) => m.userId === soleRecipientId)?.displayName || "Unknown" : ""),
    [soleRecipientId, members],
  );
  /** "you" for the current user, otherwise a short display name. */
  const nameFor = useCallback((uid: string | null | undefined) => {
    const m = members.find((mm) => mm.userId === uid);
    if (!m) return "Someone";
    return m.userId === user?.id ? "you" : shortName(m, members);
  }, [members, user?.id]);

  // Payer chips: you first, then everyone else in trip order.
  const payerOptions = useMemo(
    () => [...members].sort((a, b) => Number(b.userId === user?.id) - Number(a.userId === user?.id)),
    [members, user?.id],
  );

  const payerName = useMemo(() => {
    return members.find((m) => m.userId === payerId)?.displayName || "Unknown";
  }, [payerId, members]);

  const handleAcceptSettlement = () => {
    setCategory("settlement");
    if (!titleManuallySet || !title.trim()) {
      setTitle(`${payerName} \u2192 ${soleRecipientName}`);
    }
  };

  // Revoke the preview object URL when it is replaced or the form unmounts.
  useEffect(() => () => { if (receiptPreview) URL.revokeObjectURL(receiptPreview); }, [receiptPreview]);

  useEffect(() => () => { if (countUpRef.current) cancelAnimationFrame(countUpRef.current); }, []);

  // Animate the amount field from 0 to the scanned total.
  const countUpAmount = (target: number) => {
    if (countUpRef.current) cancelAnimationFrame(countUpRef.current);
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setAmount(String(target)); setCountingUp(false); return; }
    const decimals = Number.isInteger(target) ? 0 : 2;
    const start = performance.now();
    const duration = 700;
    setCountingUp(true);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      if (t < 1) {
        setAmount((target * eased).toFixed(decimals));
        countUpRef.current = requestAnimationFrame(tick);
      } else {
        setAmount(String(target));
        setCountingUp(false);
        countUpRef.current = null;
      }
    };
    countUpRef.current = requestAnimationFrame(tick);
  };

  const clearReceipt = () => {
    setScanError(null);
    setReceiptUnread(false);
    setReceiptFile(null);
    setReceiptPreview(null);
    setScanSummary(null);
    setScannedLineItems([]);
    setScannedTravel([]);
    setItemAssignments({});
    setQuantityAssignments({});
    if (splitMode === "byItem") setSplitMode("equal");
  };

  const handleScanReceipt = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    // Reset input so the same file can be re-selected
    e.target.value = "";
    if (picked) void processReceiptFile(picked);
  };

  // A photo captured before the sheet opened (dashboard "Scan receipt"
  // shortcut) is scanned as soon as the sheet is open. Keyed on the File
  // object so each new capture scans exactly once.
  const scannedInitialRef = useRef<File | null>(null);
  useEffect(() => {
    if (!open || !initialReceipt || scannedInitialRef.current === initialReceipt) return;
    scannedInitialRef.current = initialReceipt;
    void processReceiptFile(initialReceipt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialReceipt]);

  const processReceiptFile = async (picked: File) => {

    setScanning(true);
    setScanSummary(null);
    setScanError(null);
    setReceiptUnread(false);
    setScannedTravel([]);
    try {
      const prepared = await prepareReceipt(picked);
      setReceiptFile(prepared.file);
      setReceiptPreview(prepared.previewUrl);

      // No signal: reading the receipt needs the server. Keep the photo, let
      // the user type the amount, and upload the photo with the expense later.
      if (!navigator.onLine) {
        setReceiptUnread(true);
        trackEvent("ai_receipt_scan", { success: false, code: "offline" });
        return;
      }

      const { data, error } = await supabase.functions.invoke("scan-receipt", {
        body: {
          image: prepared.dataUrl,
          trip_start: tripStartDate ?? null,
          trip_end: tripEndDate ?? null,
          default_currency: settlementCurrency,
        },
      });

      if (error && isTransientError(error)) {
        // Signal dropped mid-scan: same as offline, keep the photo.
        setReceiptUnread(true);
        trackEvent("ai_receipt_scan", { success: false, code: "network" });
        return;
      }

      if (error || data?.error) {
        let code: string | undefined = data?.code;
        let message: string | undefined;
        // FunctionsHttpError carries the raw Response on `context`.
        const ctx = (error as { context?: Response } | null)?.context;
        try {
          const body = await ctx?.json?.();
          code = body?.code ?? code;
          message = body?.message;
        } catch { /* non-JSON error body */ }
        if (ctx?.status === 429) code = "rate_limited";
        setScanError(scanErrorMessage(code, message));
        setReceiptFile(null);
        setReceiptPreview(null);
        trackEvent("ai_receipt_scan", { success: false, code: code ?? "unknown" });
        return;
      }

      if (data.title) { setTitle(data.title); setTitleManuallySet(true); }
      const scannedAmount = Number(data.amount) || 0;
      if (scannedAmount > 0) countUpAmount(scannedAmount);
      if (data.currency) setCurrency(data.currency);
      if (data.date) setIncurredOn(data.date);
      if (data.category && CATEGORIES.some(c => c.value === data.category)) {
        setCategory(data.category);
      }
      if (data.notes) setNotes(data.notes);
      const travel = parseScannedTravel(data.travel);
      setScannedTravel(travel);
      // Store line items for "Split by item" mode with normalized totals and shared-cost rollup.
      let itemCount = 0;
      if (Array.isArray(data.line_items) && data.line_items.length > 0) {
        const items = normalizeScannedLineItems(data.line_items as LineItem[], scannedAmount) as LineItem[];
        itemCount = items.filter((i) => !i.is_shared).length;
        setScannedLineItems(items);
        setItemAssignments({});
        setQuantityAssignments({});
        // Keep the current split (Equal by default); "By item" is offered
        // as an option instead of forcing everyone to assign every line.
        if (!scannedAmount) {
          countUpAmount(sumLineItemTotals(items));
        }
      }
      setFilledPulse((n) => n + 1);
      setScanSummary(
        [
          data.title,
          itemCount > 0 ? `${itemCount} item${itemCount === 1 ? "" : "s"}` : null,
          travel.length > 0 ? "goes into Bookings and the itinerary" : null,
        ]
          .filter(Boolean).join(" · ") || "Details filled in",
      );
      trackEvent("ai_receipt_scan", { success: true, kind: prepared.kind });
    } catch (err) {
      setScanError(err instanceof ReceiptFileError ? err.message : scanErrorMessage(undefined));
      setReceiptFile(null);
      setReceiptPreview(null);
      trackEvent("ai_receipt_scan", { success: false });
    } finally {
      setScanning(false);
    }
  };

  const [submitting, setSubmitting] = useState(false);

  // Reset submitting state when modal opens/closes
  useEffect(() => {
    if (!open) setSubmitting(false);
  }, [open]);

  // The phone calendar opens inside the sheet: bring all of it into view.
  useEffect(() => {
    if (!open) { setDateOpen(false); return; }
    if (!dateOpen || !isMobile) return;
    const t = window.setTimeout(() => inlineDateRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
    return () => window.clearTimeout(t);
  }, [open, dateOpen, isMobile]);

  const handleSubmit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);

    try {
      // 'percent' is a UI-only mode; the db column only stores
      // equal/custom/byItem, so percent persists as 'custom'.
      const persistedSplitType: "equal" | "custom" | "byItem" =
        splitMode === "percent" || splitMode === "shares" ? "custom" : splitMode;

      await Promise.resolve(onSave({
        id: editingExpense?.id,
        title: title.trim(),
        amount: parsedAmount,
        currency,
        category,
        incurred_on: incurredOn,
        payer_id: payerId,
        notes: notes.trim() || undefined,
        itinerary_item_id: itineraryItemId === "none" ? null : itineraryItemId,
        receipt_file: isEditing ? undefined : receiptFile,
        travel: isEditing || scannedTravel.length === 0 ? undefined : scannedTravel,
        split_type: persistedSplitType,
        splits: computedSplits,
        lineItems: splitMode === "byItem" && scannedLineItems.length > 0 ? scannedLineItems : undefined,
        itemAssignments: splitMode === "byItem" && Object.keys(itemAssignments).length > 0 ? itemAssignments : undefined,
        quantityAssignments: splitMode === "byItem" && Object.keys(quantityAssignments).length > 0 ? quantityAssignments : undefined,
      }));

      clearDraft();
      setReceiptFile(null);
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  // Group itinerary items by day
  const groupedItems = useMemo(() => {
    const groups: Record<string, typeof itineraryItems> = {};
    for (const item of itineraryItems) {
      (groups[item.day_date] ||= []).push(item);
    }
    return groups;
  }, [itineraryItems]);

  const memberById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members]);
  const shareFor = (uid: string) => computedSplits.find((sp) => sp.user_id === uid)?.share_amount ?? 0;
  const visibleCategories = CATEGORIES.filter((c) => c.value !== "settlement" || category === "settlement");
  const submitHint = !parsedAmount
    ? "Enter an amount"
    : !title.trim()
    ? "Add a description"
    : selectedMembers.size === 0
    ? "Pick who to split with"
    : !customValid
    ? "Split doesn't add up"
    : null;

  // Amount shows thousands separators ("1,234.50"); state keeps the raw number.
  const amountInputRef = useRef<HTMLInputElement>(null);
  const amountCaretRef = useRef<number | null>(null);
  const amountDisplay = formatAmountInput(amount);
  useLayoutEffect(() => {
    const el = amountInputRef.current;
    const want = amountCaretRef.current;
    if (!el || want == null || document.activeElement !== el) return;
    amountCaretRef.current = null;
    let seen = 0;
    let pos = 0;
    while (pos < amountDisplay.length && seen < want) {
      if (amountDisplay[pos] !== ",") seen++;
      pos++;
    }
    el.setSelectionRange(pos, pos);
  }, [amountDisplay]);
  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Typing wins over a scanned amount that is still counting up.
    if (countUpRef.current) {
      cancelAnimationFrame(countUpRef.current);
      countUpRef.current = null;
      setCountingUp(false);
    }
    let v = e.target.value;
    const caret = e.target.selectionStart ?? v.length;
    // A comma the user just typed is a decimal separator (European keypads);
    // every other comma is our own thousands grouping.
    if (v.length > amountDisplay.length && caret > 0 && v[caret - 1] === "," && !v.includes(".")) {
      v = `${v.slice(0, caret - 1)}.${v.slice(caret)}`;
    }
    let raw = v.replace(/,/g, "");
    let rawCaret = v.slice(0, caret).replace(/,/g, "").length;
    // Backspace over a grouping comma deletes the digit before it.
    if (raw === amount && v.length < amountDisplay.length && rawCaret > 0) {
      raw = raw.slice(0, rawCaret - 1) + raw.slice(rawCaret);
      rawCaret -= 1;
    }
    if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
    amountCaretRef.current = rawCaret;
    setAmount(raw);
  };

  const chip = (active: boolean) =>
    cn(
      "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 h-9 text-[13px] font-medium transition-colors active:scale-[0.97]",
      active
        ? "border-[#0D9488] bg-[#0D9488] text-white shadow-sm"
        : "border-border bg-background text-foreground hover:border-[#0D9488]/40",
    );

  const sectionLabel = "block text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground";

  const todayStr = format(new Date(), "yyyy-MM-dd");
  const yesterdayStr = format(subDays(new Date(), 1), "yyyy-MM-dd");
  const dateChipClass = cn(
    "-my-1 inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted",
    dateOpen && "border-[#0D9488]/50 bg-[#0D9488]/5",
    filledPulse > 0 && "rx-field-flash",
  );
  const dateChipContent = (
    <>
      <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
      {!incurredOn
        ? "Pick date"
        : incurredOn === todayStr
        ? "Today"
        : incurredOn === yesterdayStr
        ? "Yesterday"
        : format(parse(incurredOn, "yyyy-MM-dd", new Date()), "EEE d MMM")}
      <ChevronDown className={cn("h-3 w-3 text-muted-foreground transition-transform", dateOpen && "rotate-180")} />
    </>
  );
  const datePicker = (
    <>
      <Calendar
        mode="single"
        selected={incurredOn ? parse(incurredOn, "yyyy-MM-dd", new Date()) : undefined}
        defaultMonth={incurredOn ? parse(incurredOn, "yyyy-MM-dd", new Date()) : undefined}
        onSelect={(date) => {
          if (date) setIncurredOn(format(date, "yyyy-MM-dd"));
          setDateOpen(false);
        }}
        initialFocus={!isMobile}
        className="pointer-events-auto p-3"
      />
      <div className="flex gap-2 border-t border-border px-3 py-2.5">
        {[
          { label: "Today", value: todayStr },
          { label: "Yesterday", value: yesterdayStr },
        ].map((q) => (
          <button
            key={q.label}
            type="button"
            onClick={() => { setIncurredOn(q.value); setDateOpen(false); }}
            className={chip(incurredOn === q.value)}
          >
            {q.label}
          </button>
        ))}
      </div>
    </>
  );

  const formBody = (
    <div className="space-y-5 px-4 pt-1 pb-4">
      {/* Hidden file inputs for receipt scanning */}
      <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleScanReceipt} />
      <input ref={galleryInputRef} type="file" accept="image/*,.pdf,application/pdf" className="hidden" onChange={handleScanReceipt} />

      {/* Receipt scan */}
      {!isEditing && (
        <ReceiptScanPanel
          state={(scanning ? "scanning" : receiptFile && receiptUnread ? "unread" : receiptFile && scanSummary ? "done" : scanError ? "error" : "idle") as ScanState}
          previewUrl={receiptPreview}
          summary={scanSummary}
          errorMessage={scanError}
          onReadNow={isOnline && receiptFile ? () => void processReceiptFile(receiptFile) : undefined}
          onCamera={() => fileInputRef.current?.click()}
          onUpload={() => galleryInputRef.current?.click()}
          onRemove={clearReceipt}
        />
      )}

      {/* Amount — the hero field */}
      <div key={`amount-${filledPulse}`} className={cn("rounded-2xl border border-border bg-muted/30 px-4 pt-3 pb-4", filledPulse > 0 && "rx-field-flash")}>
        <div className="flex items-center justify-between">
          <span className={sectionLabel}>Amount</span>
          <div className="w-[7.5rem]">
            <CurrencyPicker value={currency} onChange={setCurrency} suggestedCodes={[settlementCurrency, ...usedCurrencies.filter(c => c !== settlementCurrency)]} />
          </div>
        </div>
        <input
          ref={amountInputRef}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label="Amount"
          value={amountDisplay}
          onChange={handleAmountChange}
          placeholder="0.00"
          className="mt-1 w-full bg-transparent !text-[40px] font-bold leading-tight tracking-tight tabular-nums text-foreground placeholder:text-muted-foreground/40 focus:outline-none"
        />
        <Input
          value={title}
          onChange={(e) => { setTitle(e.target.value); setTitleManuallySet(true); }}
          placeholder="What was it for? e.g. Dinner at Jay Fai"
          aria-label="Description"
          className="mt-2 h-11 rounded-xl bg-background text-base"
        />
      </div>

      {/* Category */}
      <div className="space-y-2">
        <span className={sectionLabel}>Category</span>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {visibleCategories.map((c) => {
            const Icon = c.icon;
            return (
              <button key={`${c.value}-${category === c.value ? filledPulse : 0}`} type="button" onClick={() => setCategory(c.value)} className={cn(chip(category === c.value), category === c.value && filledPulse > 0 && "rx-field-flash")} style={category === c.value && filledPulse > 0 ? { animationDelay: "120ms" } : undefined} aria-pressed={category === c.value}>
                <Icon className="h-3.5 w-3.5" /> {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Paid by + date */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className={sectionLabel}>Paid by</span>
          {isMobile ? (
            <button
              key={`date-${filledPulse}`}
              type="button"
              className={dateChipClass}
              style={filledPulse > 0 ? { animationDelay: "240ms" } : undefined}
              aria-label="Expense date"
              aria-expanded={dateOpen}
              onClick={() => setDateOpen((v) => !v)}
            >
              {dateChipContent}
            </button>
          ) : (
            <Popover open={dateOpen} onOpenChange={setDateOpen}>
              <PopoverTrigger asChild>
                <button
                  key={`date-${filledPulse}`}
                  type="button"
                  className={dateChipClass}
                  style={filledPulse > 0 ? { animationDelay: "240ms" } : undefined}
                  aria-label="Expense date"
                >
                  {dateChipContent}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-auto rounded-2xl p-0 shadow-xl" align="end" collisionPadding={12}>
                {datePicker}
              </PopoverContent>
            </Popover>
          )}
        </div>
        {isMobile && dateOpen && (
          <div ref={inlineDateRef} className="animate-fade-in overflow-hidden rounded-2xl border border-border bg-white shadow-sm dark:bg-card">
            {datePicker}
          </div>
        )}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label="Paid by">
          {payerOptions.map((m) => {
            const active = m.userId === payerId;
            return (
              <button
                key={m.userId}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setPayerId(m.userId)}
                className={cn(chip(active), "h-10 gap-2 pl-1.5 pr-3.5")}
              >
                <Avatar className="h-7 w-7">
                  {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt="" />}
                  <AvatarFallback className={cn("text-[10.5px] font-semibold leading-none", active ? "bg-white/20 text-white" : "bg-[#0D9488]/10 text-[#0D9488]")}>{initials(m.displayName)}</AvatarFallback>
                </Avatar>
                {/* leading-none: the line box hugs the glyphs so flex centering is exact in Safari too */}
                <span className="leading-none">{m.userId === user?.id ? "You" : shortName(m, members)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Split */}
      <div className="space-y-2.5">
        <div className="space-y-2">
          <span className={sectionLabel}>Split</span>
          <div className="flex w-full rounded-full bg-muted p-0.5" role="tablist" aria-label="How to split">
            {[...SPLIT_MODES, ...((scannedLineItems.length > 0 || splitMode === "byItem") ? [{ value: "byItem", label: "By item" } as const] : [])].map((mode) => (
              <button
                key={mode.value}
                type="button"
                onClick={() => {
                  if (mode.value === splitMode) return;
                  setSplitMode(mode.value);
                  setCustomAmounts({});
                  // Equal split must include every current trip member by
                  // default. Without this re-broadening, a byItem -> equal
                  // edit would keep selectedMembers pinned to whoever had
                  // non-zero shares, often a single person.
                  if (mode.value === "equal") {
                    setSelectedMembers(new Set(defaultSelectedMemberIds));
                  }
                }}
                className={cn(
                  "h-8 min-w-0 flex-auto whitespace-nowrap rounded-full px-2 text-[12.5px] font-semibold transition-colors",
                  splitMode === mode.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {splitMode === "byItem" && scannedLineItems.length === 0 ? (
          // Editing an existing byItem expense whose line items live on the
          // inline card, not in this form.
          <p className="text-xs text-muted-foreground rounded-xl border border-dashed border-border bg-muted/40 p-3">
            This expense splits by line item. Edit items inline on the expense card, or switch to Equal/Amounts above to assign shares directly (line items will be cleared).
          </p>
        ) : splitMode === "byItem" ? (
          <>
            <div className="rx-fade-up">
            <ItemSplitPanel
              lineItems={scannedLineItems}
              members={members.filter((m) => selectedMembers.has(m.userId))}
              assignments={itemAssignments}
              quantityAssignments={quantityAssignments}
              onToggle={(idx, uid) => {
                setItemAssignments((prev) => {
                  const current = new Set(prev[idx] ?? []);
                  if (current.has(uid)) current.delete(uid);
                  else current.add(uid);
                  return { ...prev, [idx]: current };
                });
              }}
              onSetQuantity={(idx, uid, qty) => {
                setQuantityAssignments((prev) => {
                  const itemMap = { ...(prev[idx] ?? {}) };
                  if (qty <= 0) delete itemMap[uid];
                  else itemMap[uid] = qty;
                  return { ...prev, [idx]: itemMap };
                });
                // Also keep the assignments Set in sync for the assignee list
                setItemAssignments((prev) => {
                  const current = new Set(prev[idx] ?? []);
                  if (qty > 0) current.add(uid);
                  else current.delete(uid);
                  return { ...prev, [idx]: current };
                });
              }}
              onToggleShared={(idx) => {
                setScannedLineItems((prev) => prev.map((li, i) => i === idx ? { ...li, is_shared: !li.is_shared } : li));
                setItemAssignments((prev) => { const next = { ...prev }; delete next[idx]; return next; });
                setQuantityAssignments((prev) => { const next = { ...prev }; delete next[idx]; return next; });
              }}
              currency={currency}
            />
            </div>
            <p className="text-[11px] text-muted-foreground">
              Tap avatars to assign items. Tax and service are shared in proportion to what each person ordered.
            </p>
          </>
        ) : (
          <>
            {members.length >= 2 && (
              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {[
                  { id: "__all", label: "Everyone" },
                  ...payerOptions.map((m) => ({ id: m.userId, label: m.userId === user?.id ? "Only me" : `Only ${shortName(m, members)}` })),
                ].map((q) => {
                  const everyone = defaultSelectedMemberIds.length > 0 ? defaultSelectedMemberIds : members.map((m) => m.userId);
                  const active = q.id === "__all"
                    ? selectedMembers.size === everyone.length && everyone.every((id) => selectedMembers.has(id))
                    : selectedMembers.size === 1 && selectedMembers.has(q.id);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedMembers(new Set(q.id === "__all" ? everyone : [q.id]));
                        // One person carries the whole amount: amounts/% would
                        // just ask them to type the total again.
                        if (q.id !== "__all" && (splitMode === "custom" || splitMode === "percent")) {
                          setSplitMode("equal");
                          setCustomAmounts({});
                        }
                      }}
                      className={cn(chip(active), "h-8 px-3 text-[12.5px]")}
                    >
                      {q.label}
                    </button>
                  );
                })}
              </div>
            )}
            {scannedLineItems.length > 0 && (
              <button
                type="button"
                onClick={() => setSplitMode("byItem")}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-left text-[12.5px] text-muted-foreground transition-colors hover:bg-muted/50"
              >
                <span>Ordered different things? Split the receipt by item</span>
                <span className="shrink-0 font-semibold text-[#0D9488]">{scannedLineItems.filter((i) => !i.is_shared).length} items</span>
              </button>
            )}
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
              {members.map((m) => {
                const isSelected = selectedMembers.has(m.userId);
                const showInput = (splitMode === "custom" || splitMode === "percent") && isSelected;
                const toggle = () => {
                  const next = new Set(selectedMembers);
                  if (isSelected) next.delete(m.userId);
                  else next.add(m.userId);
                  setSelectedMembers(next);
                };
                return (
                  <div key={m.userId} className={cn("flex min-h-[52px] items-center gap-3 px-3 transition-colors", !isSelected && "bg-muted/30")}>
                    <button type="button" onClick={toggle} className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left" aria-pressed={isSelected}>
                      <span className="relative">
                        <Avatar className={cn("h-8 w-8 transition-opacity", !isSelected && "opacity-40")}>
                          {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt="" />}
                          <AvatarFallback className="bg-[#0D9488]/10 text-[11px] font-semibold text-[#0D9488]">{initials(m.displayName)}</AvatarFallback>
                        </Avatar>
                        {isSelected && (
                          <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#0D9488] ring-2 ring-background">
                            <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />
                          </span>
                        )}
                      </span>
                      <span className={cn("truncate text-sm", isSelected ? "font-medium text-foreground" : "text-muted-foreground")}>
                        {m.displayName}{m.userId === user?.id ? " (you)" : ""}
                      </span>
                    </button>
                    {showInput ? (
                      <div className="flex items-center gap-1">
                        <Input
                          type="text" inputMode="decimal"
                          className="h-9 w-24 rounded-lg px-2 text-right text-base tabular-nums"
                          value={customAmounts[m.userId] || ""}
                          onChange={(e) => setCustomAmounts({ ...customAmounts, [m.userId]: e.target.value.replace(",", ".") })}
                          placeholder={splitMode === "percent" ? "0" : "0.00"}
                          aria-label={`${m.displayName} share`}
                        />
                        {splitMode === "percent" && <span className="text-xs text-muted-foreground">%</span>}
                      </div>
                    ) : isSelected && splitMode === "shares" ? (
                      <div className="flex items-center gap-2">
                        {parsedAmount > 0 && (
                          <span className="text-[12px] tabular-nums text-muted-foreground">{formatCurrency(shareFor(m.userId), currency)}</span>
                        )}
                        <div className="flex items-center rounded-full border border-border">
                          <button
                            type="button"
                            aria-label={`Fewer shares for ${m.displayName}`}
                            onClick={() => {
                              const cur = Math.max(0, parseFloat(customAmounts[m.userId] ?? "1") || 0);
                              setCustomAmounts({ ...customAmounts, [m.userId]: String(Math.max(0, cur - 1)) });
                            }}
                            className="flex h-8 w-8 items-center justify-center text-muted-foreground"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-5 text-center text-[13px] font-semibold tabular-nums">{customAmounts[m.userId] ?? "1"}</span>
                          <button
                            type="button"
                            aria-label={`More shares for ${m.displayName}`}
                            onClick={() => {
                              const cur = Math.max(0, parseFloat(customAmounts[m.userId] ?? "1") || 0);
                              setCustomAmounts({ ...customAmounts, [m.userId]: String(cur + 1) });
                            }}
                            className="flex h-8 w-8 items-center justify-center text-muted-foreground"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : isSelected && parsedAmount > 0 && splitMode === "equal" ? (
                      <span className="text-sm tabular-nums text-muted-foreground">{formatCurrency(shareFor(m.userId), currency)}</span>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {hasNegativeSplit && <p className="text-xs text-destructive">Split amounts cannot be negative</p>}
            {(splitMode === "custom" || splitMode === "percent") && !hasNegativeSplit && !customValid && parsedAmount > 0 && (() => {
              const target = splitMode === "custom" ? parsedAmount : 100;
              const left = Math.round((target - customSum) * 100) / 100;
              const emptyIds = Array.from(selectedMembers).filter((uid) => !(parseFloat(customAmounts[uid] || "0") > 0));
              const fillRest = () => {
                if (emptyIds.length === 0 || left <= 0) return;
                const parts = splitByWeights(left, emptyIds, emptyIds.map(() => 1));
                const next = { ...customAmounts };
                for (const p of parts) next[p.user_id] = splitMode === "custom" ? p.share_amount.toFixed(2) : String(p.share_amount);
                setCustomAmounts(next);
              };
              return (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2">
                  <span className={cn("text-[12px]", left < 0 ? "text-destructive" : "text-muted-foreground")}>
                    {left < 0
                      ? `${splitMode === "custom" ? formatCurrency(-left, currency) : `${-left}%`} over the total`
                      : `${splitMode === "custom" ? formatCurrency(left, currency) : `${left}%`} left to assign`}
                  </span>
                  {left > 0 && emptyIds.length > 0 && (
                    <button type="button" onClick={fillRest} className="text-[12px] font-semibold text-[#0D9488]">
                      Split rest equally
                    </button>
                  )}
                </div>
              );
            })()}
          </>
        )}
      </div>

      {/* Who owes whom when the expense is for one person */}
      {soleRecipientId && parsedAmount > 0 && splitMode !== "byItem" && (
        <div className="rx-fade-up flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2.5">
          <p className="min-w-0 text-[13px] text-foreground">
            {category === "settlement" ? (
              <>Repayment: <span className="font-semibold">{nameFor(payerId)}</span> paid <span className="font-semibold">{nameFor(soleRecipientId)}</span> back</>
            ) : soleRecipientId === payerId ? (
              <span className="text-muted-foreground">Just for {nameFor(payerId)}. No one owes anything.</span>
            ) : (
              <>
                <span className="font-semibold">{nameFor(soleRecipientId) === "you" ? "You" : nameFor(soleRecipientId)}</span>{" "}
                {nameFor(soleRecipientId) === "you" ? "owe" : "owes"}{" "}
                <span className="font-semibold">{nameFor(payerId)}</span>{" "}
                <span className="font-semibold tabular-nums">{formatCurrency(parsedAmount, currency)}</span>
              </>
            )}
          </p>
          {soleRecipientId !== payerId && !receiptFile && (
            category === "settlement" ? (
              <button type="button" onClick={() => setCategory("other")} className="shrink-0 text-[12px] font-semibold text-muted-foreground">
                Undo
              </button>
            ) : (
              <button type="button" onClick={handleAcceptSettlement} className="shrink-0 text-[12px] font-semibold text-[#0D9488]">
                Paying back?
              </button>
            )
          )}
        </div>
      )}

      {/* Notes + link to activity, collapsed unless already filled */}
      {showMore || notes || itineraryItemId !== "none" ? (
        <div className="space-y-4">
          {itineraryItems.length > 0 && (
            <div className="space-y-2">
              <span className={sectionLabel}>Link to activity</span>
              <Select value={itineraryItemId} onValueChange={setItineraryItemId}>
                <SelectTrigger className="h-11 rounded-xl"><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {Object.entries(groupedItems).map(([date, items]) => (
                    items.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {format(new Date(date), "MMM d")} · {item.title}
                      </SelectItem>
                    ))
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-2">
            <span className={sectionLabel}>Notes</span>
            <Textarea
              ref={notesRef}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="rounded-xl text-base resize-none overflow-hidden"
              style={{ minHeight: "2.75rem" }}
            />
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setShowMore(true)} className="flex items-center gap-1 text-[13px] font-medium text-[#0D9488]">
          <ChevronDown className="h-4 w-4" /> Add notes{itineraryItems.length > 0 ? " or link an activity" : ""}
        </button>
      )}
    </div>
  );

  const formFooter = (
    <div className="border-t border-border bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
      {!isOnline && !isEditing && (
        <p className="mb-2 flex items-center justify-center gap-1.5 text-[12px] text-muted-foreground">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          No signal. It saves on your phone and syncs later.
        </p>
      )}
      <Button
        onClick={handleSubmit}
        disabled={!canSubmit || submitting}
        className="h-12 w-full rounded-xl bg-gradient-to-r from-[#0D9488] to-[#0E7490] text-[15px] font-semibold shadow-sm disabled:opacity-50"
      >
        {submitting
          ? "Saving…"
          : !canSubmit && submitHint
          ? submitHint
          : `${isEditing ? "Save changes" : "Add expense"}${parsedAmount > 0 ? ` · ${formatCurrency(parsedAmount, currency)}` : ""}`}
      </Button>
    </div>
  );

  const modalTitle = isEditing ? "Edit expense" : "Add expense";

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false}>
        <DrawerContent className="flex max-h-[92dvh] flex-col">
          <DrawerHeader className="pb-2 text-left">
            <DrawerTitle className="text-lg">{modalTitle}</DrawerTitle>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{formBody}</div>
          {formFooter}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] max-w-md flex-col gap-0 p-0">
        <DialogHeader className="px-4 pt-5 pb-2">
          <DialogTitle>{modalTitle}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">{formBody}</div>
        {formFooter}
      </DialogContent>
    </Dialog>
  );
}
