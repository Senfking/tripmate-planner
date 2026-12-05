import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  OUTBOX_STORAGE_KEY,
  __resetOutboxForTests,
  enqueueExpense,
  flushOutbox,
  getOutboxSnapshot,
  isTransientError,
  outboxItemToRow,
  retryOutboxExpenses,
  submitExpense,
  type OutboxServer,
  type NewOutboxExpense,
} from "./expenseOutbox";
import type { ExpenseRow, SplitRow } from "@/hooks/useExpenses";

const USER = "11111111-1111-4111-8111-111111111111";
const SAM = "22222222-2222-4222-8222-222222222222";
const TRIP = "c8dc3f2a-ebd1-4d57-941d-0e7db561f54f";

const networkError = () => Object.assign(new TypeError("Failed to fetch"));
const rlsError = () => ({ code: "42501", message: "new row violates row-level security policy for table \"expenses\"" });

/** In-memory stand-in for Postgres + Storage with the same duplicate rules. */
function fakeServer() {
  const expenses = new Map<string, ExpenseRow>();
  const splits: SplitRow[] = [];
  const lineItems: { expense_id: string }[] = [];
  const objects = new Set<string>();
  const fail: Partial<Record<keyof OutboxServer, () => unknown>> = {};
  const calls: string[] = [];

  const maybeFail = (op: keyof OutboxServer) => {
    calls.push(op);
    const f = fail[op];
    if (f) throw f();
  };

  const server: OutboxServer = {
    async uploadReceipt(path) {
      maybeFail("uploadReceipt");
      objects.add(path); // re-upload of the same path is treated as success by the real server
    },
    async insertExpense(row) {
      maybeFail("insertExpense");
      const id = row.id as string;
      if (expenses.has(id)) return "exists";
      const saved = { ...(row as unknown as ExpenseRow), created_at: "now", updated_at: "now" };
      expenses.set(id, saved);
      return saved;
    },
    async getExpense(id) {
      maybeFail("getExpense");
      return expenses.get(id) ?? null;
    },
    async getSplits(expenseId) {
      maybeFail("getSplits");
      return splits.filter((s) => s.expense_id === expenseId);
    },
    async insertSplits(rows) {
      maybeFail("insertSplits");
      const saved = rows.map((r, i) => ({ id: `${r.expense_id}-${splits.length + i}`, ...r }));
      splits.push(...saved);
      return saved;
    },
    async hasLineItems(expenseId) {
      maybeFail("hasLineItems");
      return lineItems.some((l) => l.expense_id === expenseId);
    },
    async saveLineItems(expenseId, items) {
      maybeFail("saveLineItems");
      items.forEach(() => lineItems.push({ expense_id: expenseId }));
    },
    async deleteExpense(id) {
      maybeFail("deleteExpense");
      expenses.delete(id);
    },
  };
  return { server, expenses, splits, lineItems, objects, fail, calls };
}

const input = (over: Partial<NewOutboxExpense> = {}): NewOutboxExpense => ({
  userId: USER,
  tripId: TRIP,
  expense: {
    title: "Beers",
    amount: 600,
    currency: "THB",
    category: "food",
    incurred_on: "2026-12-05",
    payer_id: USER,
    notes: null,
    itinerary_item_id: null,
    split_type: "equal",
    fx_rate: 36.92,
    fx_base: "EUR",
  },
  splits: [
    { user_id: USER, share_amount: 300 },
    { user_id: SAM, share_amount: 300 },
  ],
  ...over,
});

function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
}

describe("expense outbox", () => {
  let qc: QueryClient;

  beforeEach(() => {
    localStorage.clear();
    __resetOutboxForTests();
    setOnline(true);
    qc = new QueryClient();
  });
  afterEach(() => {
    setOnline(true);
    vi.useRealTimers();
  });

  it("keeps an expense on the phone while offline and sends it once online", async () => {
    const s = fakeServer();
    setOnline(false);
    const res = await submitExpense({ qc, userId: USER, server: s.server }, input());
    expect(res.queued).toBe(true);
    expect(s.calls).toEqual([]);
    expect(getOutboxSnapshot().items).toHaveLength(1);
    // Survives an app restart: it's in localStorage.
    expect(JSON.parse(localStorage.getItem(OUTBOX_STORAGE_KEY)!)).toHaveLength(1);

    setOnline(true);
    await flushOutbox({ qc, userId: USER, server: s.server });
    expect(s.expenses.size).toBe(1);
    expect(s.expenses.get(res.id)?.id).toBe(res.id);
    expect(s.splits).toHaveLength(2);
    expect(getOutboxSnapshot().items).toHaveLength(0);
    expect(localStorage.getItem(OUTBOX_STORAGE_KEY)).toBeNull();
  });

  it("saves straight away with signal", async () => {
    const s = fakeServer();
    qc.setQueryData<ExpenseRow[]>(["expenses", TRIP], []);
    const res = await submitExpense({ qc, userId: USER, server: s.server }, input());
    expect(res.queued).toBe(false);
    expect(s.expenses.size).toBe(1);
    expect(qc.getQueryData<ExpenseRow[]>(["expenses", TRIP])?.map((e) => e.id)).toEqual([res.id]);
    expect(getOutboxSnapshot().items).toHaveLength(0);
  });

  it("never duplicates when the connection drops between the expense and its splits", async () => {
    const s = fakeServer();
    const ctx = { qc, userId: USER, server: s.server };
    s.fail.insertSplits = networkError;
    const res = await submitExpense(ctx, input());
    expect(res.queued).toBe(true);
    expect(s.expenses.size).toBe(1); // the expense landed, the splits didn't
    expect(s.splits).toHaveLength(0);

    delete s.fail.insertSplits;
    await flushOutbox(ctx);
    await flushOutbox(ctx); // a second retry is harmless
    expect(s.expenses.size).toBe(1);
    expect(s.splits).toHaveLength(2);
    expect(getOutboxSnapshot().items).toHaveLength(0);
  });

  it("never duplicates when the reply is lost after everything was saved", async () => {
    const s = fakeServer();
    const ctx = { qc, userId: USER, server: s.server };
    const item = await enqueueExpense(input());
    // Simulate an earlier attempt that fully landed but never got its reply.
    await s.server.insertExpense({ id: item.id, trip_id: TRIP, ...item.expense });
    await s.server.insertSplits(item.splits.map((sp) => ({ expense_id: item.id, ...sp })));
    s.calls.length = 0;

    await flushOutbox(ctx);
    expect(s.expenses.size).toBe(1);
    expect(s.splits).toHaveLength(2);
    expect(s.calls).not.toContain("insertSplits");
    expect(getOutboxSnapshot().items).toHaveLength(0);
  });

  it("does not repeat line items on retry", async () => {
    const s = fakeServer();
    const ctx = { qc, userId: USER, server: s.server };
    const lineItems = [
      { name: "Beer", quantity: 2, unit_price: 150, total_price: 300 },
      { name: "Wings", quantity: 1, unit_price: 300, total_price: 300 },
    ];
    s.fail.saveLineItems = networkError;
    await submitExpense(ctx, input({ lineItems, itemAssignments: { 0: new Set([USER]), 1: new Set([SAM]) } }));
    expect(getOutboxSnapshot().items[0].itemAssignments).toEqual({ 0: [USER], 1: [SAM] });
    delete s.fail.saveLineItems;
    await flushOutbox(ctx);
    await flushOutbox(ctx);
    expect(s.lineItems).toHaveLength(2);
    expect(s.splits).toHaveLength(2);
  });

  it("throws and forgets the expense when the server refuses it while the user waits", async () => {
    const s = fakeServer();
    s.fail.insertExpense = rlsError;
    await expect(submitExpense({ qc, userId: USER, server: s.server }, input())).rejects.toMatchObject({ code: "42501" });
    expect(getOutboxSnapshot().items).toHaveLength(0);
  });

  it("marks a refused background sync as failed and waits for Try again", async () => {
    const s = fakeServer();
    const ctx = { qc, userId: USER, server: s.server };
    setOnline(false);
    await submitExpense(ctx, input());
    setOnline(true);
    s.fail.insertExpense = rlsError;
    await flushOutbox(ctx);
    expect(getOutboxSnapshot().items[0]).toMatchObject({ status: "failed", attempts: 1 });

    // Not retried automatically.
    delete s.fail.insertExpense;
    await flushOutbox(ctx);
    expect(s.expenses.size).toBe(0);

    retryOutboxExpenses(USER);
    await flushOutbox(ctx);
    expect(s.expenses.size).toBe(1);
    expect(getOutboxSnapshot().items).toHaveLength(0);
  });

  it("takes the expense back out if the server refuses its splits", async () => {
    const s = fakeServer();
    s.fail.insertSplits = rlsError;
    await expect(submitExpense({ qc, userId: USER, server: s.server }, input())).rejects.toBeTruthy();
    expect(s.expenses.size).toBe(0);
  });

  it("uploads the receipt photo to a fixed path and drops it only if the server refuses it", async () => {
    const s = fakeServer();
    const ctx = { qc, userId: USER, server: s.server };
    const photo = new File(["jpeg"], "receipt.jpg", { type: "image/jpeg" });
    s.fail.uploadReceipt = networkError;
    const res = await submitExpense(ctx, input({ receiptFile: photo }));
    expect(res.queued).toBe(true);
    expect(s.expenses.size).toBe(0); // the photo goes first

    delete s.fail.uploadReceipt;
    await flushOutbox(ctx);
    expect(s.objects.has(`${TRIP}/${res.id}.jpg`)).toBe(true);
    expect(s.expenses.get(res.id)?.receipt_image_path).toBe(`${TRIP}/${res.id}.jpg`);

    const s2 = fakeServer();
    s2.fail.uploadReceipt = () => ({ statusCode: "413", message: "Payload too large" });
    const res2 = await submitExpense({ qc, userId: USER, server: s2.server }, input({ receiptFile: photo }));
    expect(res2.queued).toBe(false);
    expect(s2.expenses.get(res2.id)?.receipt_image_path).toBeNull();
  });

  it("only sends the signed-in user's expenses", async () => {
    const s = fakeServer();
    setOnline(false);
    await submitExpense({ qc, userId: SAM, server: s.server }, input({ userId: SAM }));
    setOnline(true);
    await flushOutbox({ qc, userId: USER, server: s.server });
    expect(s.expenses.size).toBe(0);
    expect(getOutboxSnapshot().items).toHaveLength(1);
  });

  it("returns queued when the server is too slow, and finishes in the background", async () => {
    const s = fakeServer();
    let release!: () => void;
    const slow = new Promise<void>((r) => { release = r; });
    const realInsert = s.server.insertExpense;
    s.server.insertExpense = async (row) => { await slow; return realInsert(row); };
    const ctx = { qc, userId: USER, server: s.server };
    const res = await submitExpense(ctx, input(), { timeoutMs: 20 });
    expect(res.queued).toBe(true);
    release();
    await flushOutbox(ctx);
    expect(s.expenses.size).toBe(1);
    expect(getOutboxSnapshot().items).toHaveLength(0);
  });

  it("renders a pending item like a normal expense row", async () => {
    const item = await enqueueExpense(input());
    const row = outboxItemToRow(item);
    expect(row).toMatchObject({ id: item.id, trip_id: TRIP, amount: 600, currency: "THB", receipt_image_path: null });
  });
});

describe("isTransientError", () => {
  it("treats connection problems as temporary", () => {
    expect(isTransientError(new TypeError("Load failed"))).toBe(true);
    expect(isTransientError({ message: "TypeError: Failed to fetch", code: "" })).toBe(true);
    expect(isTransientError({ status: 503 })).toBe(true);
    expect(isTransientError({ code: "PGRST301", message: "JWT expired" })).toBe(true);
    expect(isTransientError({ name: "FunctionsFetchError", message: "Failed to send a request" })).toBe(true);
  });

  it("treats a refusal as final", () => {
    expect(isTransientError({ code: "42501", message: "new row violates row-level security policy" })).toBe(false);
    expect(isTransientError({ code: "23514", message: "check constraint" })).toBe(false);
    expect(isTransientError({ statusCode: "413", message: "Payload too large" })).toBe(false);
  });
});
