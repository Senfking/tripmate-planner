// Expense outbox: every new expense is written here first, then sent to the
// server. With signal that takes a second and the user never notices. With no
// signal the expense stays on the phone, shows in the list as "Waiting to
// sync", counts in balances, and is sent automatically when the connection
// comes back or the app is next opened (see ExpenseOutboxSync).
//
// Never creates duplicates on retry:
//   - The expense id is generated here (crypto.randomUUID) and inserted
//     explicitly. A retry of an insert that already landed fails with 23505,
//     which counts as "already there".
//   - Splits are inserted in one statement (all or nothing), and only when the
//     expense has none yet. Same for line items (one RPC transaction).
//   - The receipt photo goes to a fixed path (<trip>/<expense id>.<ext>);
//     "already exists" counts as uploaded.
//   - One sync runs at a time per tab, and across tabs via the Web Locks API.
//
// Storage: the queue is small JSON in localStorage (readable synchronously,
// so pending rows render on a cold start). Receipt photos live in IndexedDB
// (outboxReceipts.ts). The queue is scoped by user id, so another account
// signing in on the same phone never sees or sends someone else's items.
//
// This module has no Supabase import, so it can be unit-tested with a fake
// server. The real server lives in expenseOutboxServer.ts.

import type { QueryClient } from "@tanstack/react-query";
import type { ExpenseRow, SplitRow, SplitType } from "@/hooks/useExpenses";
import { putReceipt, getReceipt, deleteReceipt } from "@/lib/outboxReceipts";

export const OUTBOX_STORAGE_KEY = "junto-expense-outbox-v1";

export interface OutboxLineItem {
  name: string;
  quantity: number;
  unit_price: number | null;
  total_price: number;
  is_shared?: boolean;
}

export interface OutboxExpense {
  v: 1;
  /** Client-generated expense id; also the idempotency key. */
  id: string;
  userId: string;
  tripId: string;
  queuedAt: string;
  expense: {
    title: string;
    amount: number;
    currency: string;
    category: string;
    incurred_on: string;
    payer_id: string;
    notes: string | null;
    itinerary_item_id: string | null;
    split_type: SplitType;
    fx_rate: number | null;
    fx_base: string | null;
  };
  splits: { user_id: string; share_amount: number }[];
  lineItems?: OutboxLineItem[];
  itemAssignments?: Record<string, string[]>;
  quantityAssignments?: Record<string, Record<string, number>>;
  /** A receipt photo is stored in outboxReceipts under `id`. `uploadedPath`
   *  is set once the upload step has run: the storage path, or null when the
   *  photo was dropped so the expense itself could still sync. */
  receipt?: { ext: string; contentType: string; uploadedPath?: string | null };
  /** "failed": the server refused it (not a connection problem). It waits for
   *  the user to tap "Try again" or delete it. */
  status: "pending" | "failed";
  attempts: number;
  lastError?: string | null;
}

export interface OutboxSnapshot {
  items: readonly OutboxExpense[];
  /** Ids being sent right now (in this tab). */
  syncing: ReadonlySet<string>;
}

/** What the sync needs from the server. Every method throws on failure. */
export interface OutboxServer {
  uploadReceipt(path: string, blob: Blob, contentType: string): Promise<void>;
  /** Inserts the row with its own id. Returns "exists" when the id is already taken (an earlier attempt landed). */
  insertExpense(row: Record<string, unknown>): Promise<ExpenseRow | "exists">;
  getExpense(id: string): Promise<ExpenseRow | null>;
  getSplits(expenseId: string): Promise<SplitRow[]>;
  insertSplits(rows: { expense_id: string; user_id: string; share_amount: number }[]): Promise<SplitRow[]>;
  hasLineItems(expenseId: string): Promise<boolean>;
  saveLineItems(
    expenseId: string,
    items: OutboxLineItem[],
    assignments?: Record<number, string[]>,
    quantityAssignments?: Record<number, Record<string, number>>,
  ): Promise<void>;
  deleteExpense(id: string): Promise<void>;
}

export interface OutboxContext {
  qc: QueryClient;
  userId: string;
  server: OutboxServer;
}

/* ---------------------------------------------------------------- store */

const listeners = new Set<() => void>();
let itemsCache: OutboxExpense[] | null = null;
let syncing: ReadonlySet<string> = new Set();
let snapshot: OutboxSnapshot | null = null;
const lastErrors = new Map<string, unknown>();

function isOutboxExpense(x: unknown): x is OutboxExpense {
  const i = x as OutboxExpense | null;
  return !!i && i.v === 1 && typeof i.id === "string" && typeof i.userId === "string"
    && typeof i.tripId === "string" && !!i.expense && Array.isArray(i.splits);
}

function load(): OutboxExpense[] {
  if (itemsCache) return itemsCache;
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(OUTBOX_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    itemsCache = Array.isArray(parsed) ? parsed.filter(isOutboxExpense) : [];
  } catch {
    itemsCache = [];
  }
  return itemsCache;
}

/** Throws if the phone's storage refuses the write (quota). */
function save(items: OutboxExpense[]): void {
  if (items.length === 0) localStorage.removeItem(OUTBOX_STORAGE_KEY);
  else localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
  itemsCache = items;
  emit();
}

function emit(): void {
  snapshot = null;
  listeners.forEach((l) => l());
}

function onStorage(e: StorageEvent): void {
  if (e.key === OUTBOX_STORAGE_KEY || e.key === null) {
    itemsCache = null;
    emit();
  }
}

export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1 && typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export function getOutboxSnapshot(): OutboxSnapshot {
  if (!snapshot) snapshot = { items: load(), syncing };
  return snapshot;
}

export function getOutboxItem(id: string): OutboxExpense | undefined {
  return load().find((i) => i.id === id);
}

export function hasPendingOutboxItems(userId: string): boolean {
  return load().some((i) => i.userId === userId && i.status === "pending");
}

function updateItem(id: string, patch: Partial<OutboxExpense>): void {
  const items = load();
  const idx = items.findIndex((i) => i.id === id);
  if (idx < 0) return;
  const next = items.slice();
  next[idx] = { ...items[idx], ...patch };
  try {
    save(next);
  } catch {
    // Progress bookkeeping only; the next attempt redoes the work idempotently.
  }
}

function removeItem(id: string): void {
  lastErrors.delete(id);
  const items = load();
  if (items.some((i) => i.id === id)) save(items.filter((i) => i.id !== id));
  void deleteReceipt(id);
}

function setSyncing(id: string, on: boolean): void {
  const next = new Set(syncing);
  if (on) next.add(id); else next.delete(id);
  syncing = next;
  emit();
}

/** Deletes an expense that hasn't synced. Refuses while it is being sent. */
export function discardOutboxExpense(id: string): boolean {
  if (syncing.has(id)) return false;
  removeItem(id);
  return true;
}

/** Puts failed items (one, or all of this user's) back in line. */
export function retryOutboxExpenses(userId: string, id?: string): void {
  const items = load();
  let changed = false;
  const next = items.map((i) => {
    if (i.userId !== userId || i.status !== "failed" || (id && i.id !== id)) return i;
    changed = true;
    return { ...i, status: "pending" as const, lastError: null };
  });
  if (changed) save(next);
}

/* -------------------------------------------------------------- enqueue */

export interface NewOutboxExpense {
  id?: string;
  userId: string;
  tripId: string;
  expense: OutboxExpense["expense"];
  splits: OutboxExpense["splits"];
  lineItems?: OutboxLineItem[];
  itemAssignments?: Record<number, Set<string> | string[]>;
  quantityAssignments?: Record<number, Record<string, number>>;
  receiptFile?: Blob | null;
}

function receiptExt(file: Blob): string {
  const name = (file as File).name ?? "";
  const fromName = name.includes(".") ? name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  if (fromName) return fromName.slice(0, 5);
  return file.type === "application/pdf" ? "pdf" : "jpg";
}

export async function enqueueExpense(input: NewOutboxExpense): Promise<OutboxExpense> {
  const id = input.id ?? crypto.randomUUID();
  let receipt: OutboxExpense["receipt"];
  if (input.receiptFile) {
    await putReceipt(id, input.receiptFile);
    receipt = { ext: receiptExt(input.receiptFile), contentType: input.receiptFile.type || "image/jpeg" };
  }
  const item: OutboxExpense = {
    v: 1,
    id,
    userId: input.userId,
    tripId: input.tripId,
    queuedAt: new Date().toISOString(),
    expense: input.expense,
    splits: input.splits,
    ...(input.lineItems?.length ? { lineItems: input.lineItems } : {}),
    ...(input.itemAssignments
      ? {
          itemAssignments: Object.fromEntries(
            Object.entries(input.itemAssignments).map(([k, v]) => [k, Array.from(v)]),
          ),
        }
      : {}),
    ...(input.quantityAssignments ? { quantityAssignments: input.quantityAssignments } : {}),
    ...(receipt ? { receipt } : {}),
    status: "pending",
    attempts: 0,
    lastError: null,
  };
  try {
    save([...load(), item]);
  } catch {
    await deleteReceipt(id);
    throw new Error("Couldn't save this expense on your phone. Free up some storage and try again.");
  }
  return item;
}

/* --------------------------------------------------------------- errors */

export function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/** True for problems that go away by themselves: no connection, timeouts,
 *  server hiccups, an expired session. False when the server refused the
 *  data, which retrying won't fix. */
export function isTransientError(err: unknown): boolean {
  if (!isOnline()) return true;
  if (!err) return false;
  if (err instanceof TypeError) return true;
  const e = err as Record<string, unknown>;
  const name = typeof e.name === "string" ? e.name : "";
  if (name === "FunctionsFetchError" || name === "AbortError" || name === "TimeoutError") return true;
  const msg = typeof e.message === "string" ? e.message.toLowerCase() : "";
  if (/failed to fetch|load failed|networkerror|network request failed|fetch failed|network connection was lost|appears to be offline|timed out|timeout/.test(msg)) {
    return true;
  }
  if (msg.includes("jwt expired") || msg.includes("jwt is expired") || msg.includes("invalid jwt")) return true;
  const code = typeof e.code === "string" ? e.code : "";
  if (code === "PGRST301" || code === "28000") return true;
  const rawStatus = e.status ?? e.statusCode;
  const status = typeof rawStatus === "number" ? rawStatus : typeof rawStatus === "string" ? Number(rawStatus) : NaN;
  if (status === 0 || status === 401 || status === 408 || status === 425 || status === 429 || status >= 500) return true;
  return false;
}

function messageOf(err: unknown): string {
  const m = (err as { message?: unknown } | null)?.message;
  return (typeof m === "string" && m) ? m.slice(0, 300) : "Unknown error";
}

/* ----------------------------------------------------------------- sync */

/** Sends one queued expense. Safe to call again after any failure. */
export async function syncOutboxItem(item: OutboxExpense, server: OutboxServer): Promise<{ expense: ExpenseRow; splits: SplitRow[] }> {
  // 1. Receipt photo. A photo the server refuses is dropped rather than
  //    blocking the money.
  let receiptPath: string | null = item.receipt?.uploadedPath ?? null;
  if (item.receipt && item.receipt.uploadedPath === undefined) {
    const blob = await getReceipt(item.id);
    receiptPath = null;
    if (blob) {
      const path = `${item.tripId}/${item.id}.${item.receipt.ext}`;
      try {
        await server.uploadReceipt(path, blob, item.receipt.contentType);
        receiptPath = path;
      } catch (err) {
        if (isTransientError(err)) throw err;
      }
    }
    updateItem(item.id, { receipt: { ...item.receipt, uploadedPath: receiptPath } });
  }

  // 2. The expense row, with the id chosen on the phone.
  const inserted = await server.insertExpense({
    id: item.id,
    trip_id: item.tripId,
    ...item.expense,
    receipt_image_path: receiptPath,
  });
  const fresh = inserted !== "exists";
  const expense = fresh ? inserted : await server.getExpense(item.id);
  if (!expense) throw new Error("This expense was removed before it could sync.");

  // 3. Splits, unless an earlier attempt already saved them.
  let splits: SplitRow[] = fresh ? [] : await server.getSplits(item.id);
  if (splits.length === 0 && item.splits.length > 0) {
    try {
      splits = await server.insertSplits(item.splits.map((s) => ({ expense_id: item.id, ...s })));
    } catch (err) {
      // An expense without splits breaks balances. If the server refused the
      // splits, take the expense back out too; the item is marked failed.
      if (!isTransientError(err)) await server.deleteExpense(item.id).catch(() => {});
      throw err;
    }
  }

  // 4. Line items for "split by item". The money is already saved by now
  //    (splits hold each person's share), so a refused line-item save is not
  //    worth failing the expense over.
  if (item.lineItems?.length) {
    try {
      if (fresh || !(await server.hasLineItems(item.id))) {
        await server.saveLineItems(
          item.id,
          item.lineItems,
          item.itemAssignments as Record<number, string[]> | undefined,
          item.quantityAssignments as Record<number, Record<string, number>> | undefined,
        );
      }
    } catch (err) {
      if (isTransientError(err)) throw err;
    }
  }

  return { expense, splits };
}

/** Puts a synced expense into the list caches straight away (see CLAUDE.md
 *  note 11), then asks the server to confirm. */
export function applySyncedExpenseToCache(
  qc: QueryClient,
  tripId: string,
  { expense, splits }: { expense: ExpenseRow; splits: SplitRow[] },
): void {
  const list = qc.getQueryData<ExpenseRow[]>(["expenses", tripId]);
  if (list) {
    qc.setQueryData<ExpenseRow[]>(
      ["expenses", tripId],
      list.some((e) => e.id === expense.id) ? list.map((e) => (e.id === expense.id ? expense : e)) : [expense, ...list],
    );
  }
  const splitList = qc.getQueryData<SplitRow[]>(["expense-splits", tripId]);
  if (splitList) {
    qc.setQueryData<SplitRow[]>(["expense-splits", tripId], [
      ...splitList.filter((s) => s.expense_id !== expense.id),
      ...splits,
    ]);
  }
  qc.invalidateQueries({ queryKey: ["expenses", tripId] });
  qc.invalidateQueries({ queryKey: ["expense-splits", tripId] });
  qc.invalidateQueries({ queryKey: ["expenses-summary", tripId] });
  qc.invalidateQueries({ queryKey: ["global-expenses"] });
}

async function withCrossTabLock(fn: () => Promise<void>): Promise<void> {
  const locks = typeof navigator !== "undefined"
    ? (navigator as Navigator & { locks?: { request: (name: string, cb: () => Promise<void>) => Promise<void> } }).locks
    : undefined;
  if (locks?.request) {
    await locks.request("junto-expense-outbox", fn);
    return;
  }
  await fn();
}

// After a connection failure, timer-driven retries back off (30s doubling to
// 5 min) so a phone on bad signal doesn't hammer the server or the error
// logs. Reconnecting, reopening the app and new saves still retry at once.
let backoffMs = 0;
let backoffUntil = 0;

export function isOutboxBackingOff(): boolean {
  return Date.now() < backoffUntil;
}

async function flushOnce(ctx: OutboxContext): Promise<void> {
  itemsCache = null; // another tab may have sent or added items
  const queue = load()
    .filter((i) => i.userId === ctx.userId && i.status === "pending")
    .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));

  for (const queued of queue) {
    if (!isOnline()) return;
    const item = getOutboxItem(queued.id);
    if (!item || item.status !== "pending") continue;
    setSyncing(item.id, true);
    try {
      const result = await syncOutboxItem(item, ctx.server);
      applySyncedExpenseToCache(ctx.qc, item.tripId, result);
      removeItem(item.id);
      backoffMs = 0;
      backoffUntil = 0;
    } catch (err) {
      lastErrors.set(item.id, err);
      const transient = isTransientError(err);
      updateItem(item.id, {
        attempts: item.attempts + 1,
        lastError: messageOf(err),
        ...(transient ? {} : { status: "failed" as const }),
      });
      // Connection trouble: everything behind it would fail too.
      if (transient) {
        backoffMs = Math.min(Math.max(30_000, backoffMs * 2), 5 * 60_000);
        backoffUntil = Date.now() + backoffMs;
        return;
      }
    } finally {
      setSyncing(item.id, false);
    }
  }
}

let flushing: Promise<void> | null = null;
let flushAgain = false;

/** Sends everything this user has waiting. Concurrent calls share one run. */
export function flushOutbox(ctx: OutboxContext): Promise<void> {
  if (flushing) {
    flushAgain = true;
    return flushing;
  }
  flushing = (async () => {
    try {
      do {
        flushAgain = false;
        await withCrossTabLock(() => flushOnce(ctx));
      } while (flushAgain && isOnline());
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface SubmitResult {
  id: string;
  /** True when it is saved on the phone but not on the server yet. */
  queued: boolean;
}

/**
 * Saves a new expense: into the outbox first, then straight to the server if
 * there is signal. Resolves `queued: true` when the server can't be reached
 * (or doesn't answer within `timeoutMs`); the outbox keeps trying. Throws only
 * when the server refused the expense, so the form can stay open with the
 * user's input.
 */
export async function submitExpense(
  ctx: OutboxContext,
  input: NewOutboxExpense,
  { timeoutMs = 10_000 }: { timeoutMs?: number } = {},
): Promise<SubmitResult> {
  const item = await enqueueExpense(input);
  if (!isOnline()) return { id: item.id, queued: true };

  await Promise.race([flushOutbox(ctx), delay(timeoutMs)]);

  const left = getOutboxItem(item.id);
  if (!left) return { id: item.id, queued: false };
  if (left.status === "failed") {
    const err = lastErrors.get(item.id) ?? new Error(left.lastError || "Couldn't add the expense");
    removeItem(item.id);
    throw err;
  }
  return { id: item.id, queued: true };
}

/* ------------------------------------------------------------ display */

export function outboxItemToRow(item: OutboxExpense): ExpenseRow {
  return {
    id: item.id,
    trip_id: item.tripId,
    ...item.expense,
    receipt_image_path: null,
    settle_rate: null,
    settle_currency: null,
    created_at: item.queuedAt,
    updated_at: item.queuedAt,
  };
}

export function outboxItemToSplits(item: OutboxExpense): SplitRow[] {
  return item.splits.map((s, i) => ({ id: `${item.id}:${i}`, expense_id: item.id, ...s }));
}

/** Test helper: forget in-memory state so the next read comes from storage. */
export function __resetOutboxForTests(): void {
  itemsCache = null;
  syncing = new Set();
  snapshot = null;
  lastErrors.clear();
  flushing = null;
  flushAgain = false;
  backoffMs = 0;
  backoffUntil = 0;
}
