import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Settlement, formatCurrency } from "@/lib/settlementCalc";
import { ArrowRight, CheckCircle2, ChevronRight, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SettleConfirmDrawer } from "./SettleConfirmDrawer";
import { PayDrawer } from "@/components/payments/PayDrawer";
import { PaymentMethodsSheet } from "@/components/payments/PaymentMethodsSheet";
import { usePaymentMethodsFor, useMyPaymentMethods } from "@/hooks/usePaymentMethods";
import { hasPaymentMethods } from "@/lib/paymentMethods";
import { cn } from "@/lib/utils";

export interface SettlementProgress {
  /** pairKey = `${from}→${to}` */
  pairKey: string;
  totalOwed: number;
  totalSettled: number;
  remaining: number;
}

interface Props {
  settlements: Settlement[];
  currency: string;
  settlementProgress: SettlementProgress[];
  totalSettledOverall: number;
  onSettle: (data: {
    title: string;
    amount: number;
    currency: string;
    category: string;
    incurred_on: string;
    payer_id: string;
    notes: string;
    splits: { user_id: string; share_amount: number }[];
  }) => void;
}

export function SettleUpSection({ settlements, currency, settlementProgress, totalSettledOverall, onSettle }: Props) {
  const { user } = useAuth();
  const [confirmSettlement, setConfirmSettlement] = useState<Settlement | null>(null);
  const [paySettlement, setPaySettlement] = useState<Settlement | null>(null);
  const [editMethodsOpen, setEditMethodsOpen] = useState(false);
  const { data: methodsByUser } = usePaymentMethodsFor(settlements.map((s) => s.to));
  const { data: myMethods, isFetched: myMethodsLoaded } = useMyPaymentMethods();

  if (settlements.length === 0) return null;

  const progressMap = new Map(settlementProgress.map((p) => [p.pairKey, p]));
  const owedToMe = settlements.some((s) => s.to === user?.id);

  return (
    <>
      <div className="space-y-2">
        {totalSettledOverall > 0.005 && (
          <p className="text-xs text-muted-foreground">
            {formatCurrency(totalSettledOverall, currency)} settled so far across all members
          </p>
        )}
        {settlements.map((s, i) => {
          const iAmDebtor = s.from === user?.id;
          const iAmCreditor = s.to === user?.id;
          const pairKey = `${s.from}→${s.to}`;
          const progress = progressMap.get(pairKey);
          const hasProgress = progress && progress.totalSettled > 0.005;
          const progressPct = hasProgress
            ? Math.min(100, Math.round((progress.totalSettled / progress.totalOwed) * 100))
            : 0;
          const recipientHasMethods = hasPaymentMethods(methodsByUser?.[s.to]);

          return (
            <div
              key={i}
              className={cn("rounded-2xl border border-border bg-card p-3", !iAmDebtor && !iAmCreditor && "opacity-60")}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5 text-[14px]">
                  {iAmDebtor ? (
                    <span className="truncate">
                      You owe <span className="font-semibold">{s.toName}</span>
                    </span>
                  ) : iAmCreditor ? (
                    <span className="truncate">
                      <span className="font-semibold">{s.fromName}</span> owes you
                    </span>
                  ) : (
                    <span className="truncate text-muted-foreground">
                      {s.fromName}
                      <ArrowRight className="mx-1 inline h-3.5 w-3.5" />
                      {s.toName}
                    </span>
                  )}
                </div>
                <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums">
                  {formatCurrency(s.amount, currency)}
                </span>
              </div>

              {/* Settlement progress bar */}
              {hasProgress && (
                <div className="mt-2 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Settled so far</span>
                    <span className="tabular-nums">{formatCurrency(progress.totalSettled, currency)} of {formatCurrency(progress.totalOwed, currency)}</span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-[#0D9488] transition-all" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>
              )}

              {iAmDebtor && (
                <div className="mt-2.5 flex items-center justify-end gap-2">
                  {recipientHasMethods ? (
                    <>
                      <Button variant="ghost" size="sm" className="h-8 rounded-full px-3 text-[12.5px] text-muted-foreground" onClick={() => setConfirmSettlement(s)}>
                        Already paid
                      </Button>
                      <Button size="sm" className="h-8 rounded-full bg-[#0D9488] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0F766E]" onClick={() => setPaySettlement(s)}>
                        Pay {s.toName.split(" ")[0]}
                      </Button>
                    </>
                  ) : (
                    <Button variant="outline" size="sm" className="h-8 gap-1.5 rounded-full px-3 text-[12.5px]" onClick={() => setPaySettlement(s)}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> I paid this
                    </Button>
                  )}
                </div>
              )}

              {iAmCreditor && (
                <div className="mt-2.5 flex justify-end">
                  <Button variant="outline" size="sm" className="h-8 gap-1.5 rounded-full px-3 text-[12.5px]" onClick={() => setConfirmSettlement(s)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark as received
                  </Button>
                </div>
              )}
            </div>
          );
        })}

        {owedToMe && myMethodsLoaded && !hasPaymentMethods(myMethods) && (
          <button
            type="button"
            onClick={() => setEditMethodsOpen(true)}
            className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-border px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border">
              <Wallet className="h-4 w-4 text-foreground" strokeWidth={1.75} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-foreground">Get paid back faster</span>
              <span className="block text-[12px] text-muted-foreground">Add your Revolut, PayPal or IBAN so friends can pay in one tap.</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        )}
      </div>

      <PayDrawer
        open={!!paySettlement}
        onOpenChange={(open) => { if (!open) setPaySettlement(null); }}
        recipientName={paySettlement?.toName ?? ""}
        amount={paySettlement?.amount ?? 0}
        currency={currency}
        methods={paySettlement ? methodsByUser?.[paySettlement.to] : null}
        onMarkPaid={() => {
          const s = paySettlement;
          setPaySettlement(null);
          // Let the pay sheet close before the confirm sheet opens.
          setTimeout(() => setConfirmSettlement(s), 250);
        }}
      />

      <PaymentMethodsSheet open={editMethodsOpen} onOpenChange={setEditMethodsOpen} />

      <SettleConfirmDrawer
        settlement={confirmSettlement}
        currency={currency}
        onOpenChange={(open) => { if (!open) setConfirmSettlement(null); }}
        onConfirm={(data) => {
          onSettle(data);
          setConfirmSettlement(null);
        }}
      />
    </>
  );
}
