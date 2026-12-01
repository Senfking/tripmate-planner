import { useMemo } from "react";
import { useExpenses } from "@/hooks/useExpenses";
import { ExpenseFormModal } from "./ExpenseFormModal";

type Props = {
  tripId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Photo captured by the dashboard's "Scan receipt" shortcut. */
  initialReceipt?: File | null;
  tripStartDate?: string | null;
  tripEndDate?: string | null;
};

/**
 * Add-expense sheet that can be opened from anywhere on the trip page
 * without navigating to the Expenses tab. Mounted only while in use so the
 * expense queries don't run on every dashboard render.
 */
export function QuickAddExpense({ tripId, open, onOpenChange, initialReceipt, tripStartDate, tripEndDate }: Props) {
  const { expenses, members, settlementCurrency, itineraryItems, addExpense } = useExpenses(tripId);

  const usedCurrencies = useMemo(
    () => Array.from(new Set((expenses ?? []).map((e) => e.currency).filter(Boolean))),
    [expenses],
  );

  // The form resets when its member list changes, which would wipe an
  // in-flight receipt scan. Wait until members are loaded before opening.
  const ready = members.length > 0;

  return (
    <ExpenseFormModal
      open={open && ready}
      onOpenChange={onOpenChange}
      tripId={tripId}
      tripStartDate={tripStartDate}
      tripEndDate={tripEndDate}
      initialReceipt={initialReceipt}
      members={members}
      settlementCurrency={settlementCurrency}
      itineraryItems={itineraryItems}
      usedCurrencies={usedCurrencies}
      onSave={async (data) => {
        await addExpense.mutateAsync({ ...data, trip_id: tripId } as Parameters<typeof addExpense.mutateAsync>[0]);
      }}
    />
  );
}
