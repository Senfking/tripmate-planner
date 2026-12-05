import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { ensureFreshSession } from "@/lib/sessionRefresh";
import type { PaymentMethods } from "@/lib/paymentMethods";

const KEY = "payment-methods";

/**
 * Payment details for a set of users (RLS returns only yourself and people
 * you share a trip with). Keyed per user id list; rows are plain JSON.
 */
export function usePaymentMethodsFor(userIds: string[]) {
  const ids = Array.from(new Set(userIds.filter(Boolean))).sort();
  return useQuery({
    queryKey: [KEY, "users", ids],
    queryFn: async () => {
      const { data, error } = await supabase.from("payment_methods").select("*").in("user_id", ids);
      if (error) throw error;
      const map: Record<string, PaymentMethods> = {};
      for (const row of data ?? []) map[row.user_id] = row as PaymentMethods;
      return map;
    },
    enabled: ids.length > 0,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}

/** The signed-in user's own payment details, plus a save mutation. */
export function useMyPaymentMethods() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = user?.id;

  const query = useQuery({
    queryKey: [KEY, "me", uid],
    queryFn: async () => {
      const { data, error } = await supabase.from("payment_methods").select("*").eq("user_id", uid!).maybeSingle();
      if (error) throw error;
      return (data as PaymentMethods | null) ?? null;
    },
    enabled: !!uid,
  });

  const save = useMutation({
    mutationFn: async (values: Omit<PaymentMethods, "user_id" | "updated_at">) => {
      if (!uid) throw new Error("Not signed in");
      await ensureFreshSession();
      const row = { ...values, user_id: uid, updated_at: new Date().toISOString() };
      const { data, error } = await supabase.from("payment_methods").upsert(row).select("*").single();
      if (error) throw error;
      return data as PaymentMethods;
    },
    onSuccess: (row) => {
      qc.setQueryData([KEY, "me", uid], row);
      qc.invalidateQueries({ queryKey: [KEY] });
      toast.success("Payment details saved");
    },
    onError: () => toast.error("Couldn't save your payment details. Please try again."),
  });

  return { ...query, save };
}
