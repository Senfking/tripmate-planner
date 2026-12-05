import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import {
  discardOutboxExpense,
  flushOutbox,
  getOutboxSnapshot,
  hasPendingOutboxItems,
  isOnline,
  isOutboxBackingOff,
  retryOutboxExpenses,
  subscribeOutbox,
  type OutboxContext,
} from "@/lib/expenseOutbox";
import { supabaseOutboxServer } from "@/lib/expenseOutboxServer";

export type OutboxSyncState = "pending" | "syncing" | "failed";

/** Live view of the expenses waiting on this phone. */
export function useOutboxSnapshot() {
  return useSyncExternalStore(subscribeOutbox, getOutboxSnapshot, getOutboxSnapshot);
}

export function useOutboxContext(): OutboxContext | null {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;
  return useMemo(
    () => (userId ? { qc, userId, server: supabaseOutboxServer(userId) } : null),
    [qc, userId],
  );
}

/** Actions on the outbox for the signed-in user. */
export function useOutboxActions() {
  const ctx = useOutboxContext();
  return useMemo(
    () => ({
      discard: (id: string) => discardOutboxExpense(id),
      retry: (id?: string) => {
        if (!ctx) return;
        retryOutboxExpenses(ctx.userId, id);
        if (isOnline()) void flushOutbox(ctx);
      },
    }),
    [ctx],
  );
}

/**
 * Mounted once at the app root. Sends waiting expenses when the app opens,
 * when the connection comes back, when the app returns to the foreground, and
 * on a 30-second timer while anything is waiting (iOS home-screen apps don't
 * always fire "online"). The timer backs off after connection failures.
 */
export function ExpenseOutboxSync() {
  const ctx = useOutboxContext();

  useEffect(() => {
    if (!ctx) return;
    const kick = () => {
      if (isOnline() && hasPendingOutboxItems(ctx.userId)) void flushOutbox(ctx);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") kick();
    };
    const onTimer = () => {
      if (!isOutboxBackingOff()) kick();
    };
    kick();
    window.addEventListener("online", kick);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onTimer, 30_000);
    return () => {
      window.removeEventListener("online", kick);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [ctx]);

  return null;
}
