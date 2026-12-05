import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/settlementCalc";
import { paymentOptions, type PaymentMethods } from "@/lib/paymentMethods";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipientName: string;
  amount: number;
  currency: string;
  methods: PaymentMethods | null | undefined;
  /** Opens the "record payment" confirmation. */
  onMarkPaid: () => void;
};

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** "Pay Natalia": her payment options as one-tap links, then record the payment. */
export function PayDrawer({ open, onOpenChange, recipientName, amount, currency, methods, onMarkPaid }: Props) {
  const [copied, setCopied] = useState<string | null>(null);
  const options = paymentOptions(methods, amount, currency);
  const first = recipientName.split(" ")[0] || recipientName;

  const copy = async (key: string, text: string, what: string) => {
    if (await copyText(text)) {
      setCopied(key);
      toast.success(`${what} copied`);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1600);
    } else {
      toast.error("Couldn't copy. Long-press to copy instead.");
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[94dvh]">
        <div className="overflow-y-auto pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <DrawerHeader className="text-left">
            <DrawerDescription>Pay {first}</DrawerDescription>
            <DrawerTitle className="text-[32px] font-bold leading-tight tracking-tight tabular-nums">
              {formatCurrency(amount, currency)}
            </DrawerTitle>
            <button
              type="button"
              onClick={() => copy("amount", amount.toFixed(2), "Amount")}
              className="mt-1 inline-flex w-fit items-center gap-1 text-[12.5px] font-medium text-[#0D9488]"
            >
              {copied === "amount" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy amount
            </button>
          </DrawerHeader>

          <div className="px-4">
            {options.length === 0 ? (
              <p className="rounded-2xl bg-muted/60 p-4 text-[13px] text-muted-foreground">
                {first} hasn't added payment details yet. Pay them however you usually do, then record it below.
              </p>
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                {options.map((o) => (
                  <li key={o.kind} className="flex min-h-[60px] items-center gap-3 px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-medium text-muted-foreground">{o.label}</p>
                      <p className="truncate text-[14.5px] font-medium text-foreground">{o.display}</p>
                    </div>
                    {o.href ? (
                      <Button asChild variant="outline" className="h-9 shrink-0 rounded-full px-3.5 text-[13px]">
                        <a href={o.href} target="_blank" rel="noopener noreferrer">
                          Open <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                        </a>
                      </Button>
                    ) : o.copy ? (
                      <Button variant="outline" className="h-9 shrink-0 rounded-full px-3.5 text-[13px]" onClick={() => copy(o.kind, o.copy!, o.kind === "iban" ? "IBAN" : "Details")}>
                        {copied === o.kind ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
                        {copied === o.kind ? "Copied" : "Copy"}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="px-4 pt-4">
            <Button className="h-12 w-full rounded-xl bg-[#0D9488] text-[15px] font-semibold text-white hover:bg-[#0F766E]" onClick={onMarkPaid}>
              I've paid {first}
            </Button>
            <p className="mt-2 text-center text-[11.5px] text-muted-foreground">Recording it updates everyone's balance.</p>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
