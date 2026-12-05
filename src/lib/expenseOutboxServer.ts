// The real server behind the expense outbox (see expenseOutbox.ts).
import { supabase } from "@/integrations/supabase/client";
import { withAuthRetry } from "@/lib/safeQuery";
import { saveLineItems } from "@/hooks/useLineItemClaims";
import type { ExpenseRow, SplitRow } from "@/hooks/useExpenses";
import type { OutboxServer } from "@/lib/expenseOutbox";

function isAlreadyUploaded(err: unknown): boolean {
  const e = err as { message?: unknown; status?: unknown; statusCode?: unknown } | null;
  const msg = typeof e?.message === "string" ? e.message.toLowerCase() : "";
  return e?.status === 409 || e?.statusCode === "409" || e?.statusCode === 409
    || msg.includes("already exists") || msg.includes("duplicate");
}

export function supabaseOutboxServer(userId?: string): OutboxServer {
  const op = (name: string, context: Record<string, unknown>) => ({ name, context, userId });

  return {
    async uploadReceipt(path, blob, contentType) {
      // Storage has no UPDATE policy for receipts, so no upsert: a second
      // upload of the same path answers "already exists", which is success.
      const { error } = await supabase.storage.from("receipt-images").upload(path, blob, { contentType });
      if (error && !isAlreadyUploaded(error)) throw error;
    },

    insertExpense: (row) =>
      withAuthRetry<ExpenseRow | "exists">(
        async () => {
          const { data, error } = await supabase.from("expenses").insert(row as never).select("*").single();
          if (error) {
            if (error.code === "23505") return "exists";
            throw error;
          }
          return data as unknown as ExpenseRow;
        },
        op("expense_insert", { trip_id: row.trip_id, expense_id: row.id, currency: row.currency, split_type: row.split_type }),
      ),

    getExpense: (id) =>
      withAuthRetry(
        async () => {
          const { data, error } = await supabase.from("expenses").select("*").eq("id", id).maybeSingle();
          if (error) throw error;
          return (data as unknown as ExpenseRow) ?? null;
        },
        op("expense_select_one", { expense_id: id }),
      ),

    getSplits: (expenseId) =>
      withAuthRetry(
        async () => {
          const { data, error } = await supabase.from("expense_splits").select("*").eq("expense_id", expenseId);
          if (error) throw error;
          return (data ?? []) as SplitRow[];
        },
        op("expense_splits_select_one", { expense_id: expenseId }),
      ),

    insertSplits: (rows) =>
      withAuthRetry(
        async () => {
          const { data, error } = await supabase.from("expense_splits").insert(rows).select("*");
          if (error) throw error;
          return (data ?? []) as SplitRow[];
        },
        op("expense_splits_insert", { expense_id: rows[0]?.expense_id, split_count: rows.length }),
      ),

    hasLineItems: (expenseId) =>
      withAuthRetry(
        async () => {
          const { data, error } = await supabase.from("expense_line_items").select("id").eq("expense_id", expenseId).limit(1);
          if (error) throw error;
          return (data ?? []).length > 0;
        },
        op("expense_line_items_exists", { expense_id: expenseId }),
      ),

    saveLineItems: (expenseId, items, assignments, quantityAssignments) =>
      withAuthRetry(
        () => saveLineItems(expenseId, items, assignments, quantityAssignments),
        op("expense_line_items_save", { expense_id: expenseId, item_count: items.length }),
      ),

    async deleteExpense(id) {
      await supabase.from("expenses").delete().eq("id", id);
    },
  };
}
