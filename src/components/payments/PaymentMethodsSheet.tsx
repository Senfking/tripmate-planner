import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useMyPaymentMethods } from "@/hooks/usePaymentMethods";
import { cleanHandle, cleanIban, formatIban, isValidHandle, isValidIban } from "@/lib/paymentMethods";
import { cn } from "@/lib/utils";

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

type Form = { revolut: string; paypal: string; wise: string; iban: string; account_name: string; note: string };
const EMPTY: Form = { revolut: "", paypal: "", wise: "", iban: "", account_name: "", note: "" };

function Field({
  label, prefix, hint, error, children,
}: { label: string; prefix?: string; hint?: string; error?: string | null; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[12px] font-semibold text-foreground">{label}</span>
      <div className={cn("flex h-11 items-center rounded-xl border bg-background pr-1 focus-within:ring-2 focus-within:ring-[#0D9488]/30", error ? "border-destructive" : "border-input")}>
        {prefix && <span className="pl-3 text-[14px] text-muted-foreground">{prefix}</span>}
        {children}
      </div>
      {error ? <span className="block text-[11.5px] text-destructive">{error}</span> : hint ? <span className="block text-[11.5px] text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

const inputCls = "h-full border-0 bg-transparent px-2 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0";

/** "How friends pay you back": Revolut / PayPal / Wise handles, IBAN, free note. */
export function PaymentMethodsSheet({ open, onOpenChange }: Props) {
  const { data, save } = useMyPaymentMethods();
  const [form, setForm] = useState<Form>(EMPTY);

  useEffect(() => {
    if (!open) return;
    setForm({
      revolut: data?.revolut ?? "",
      paypal: data?.paypal ?? "",
      wise: data?.wise ?? "",
      iban: data?.iban ? formatIban(data.iban) : "",
      account_name: data?.account_name ?? "",
      note: data?.note ?? "",
    });
  }, [open, data]);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  // Pasted links / "@name" become the bare handle once the field is left.
  const tidy = (k: "revolut" | "paypal" | "wise") => () => setForm((f) => ({ ...f, [k]: f[k] ? cleanHandle(f[k]) : "" }));

  const handle = (v: string) => cleanHandle(v);
  const errors = {
    revolut: form.revolut && !isValidHandle(handle(form.revolut)) ? "Use your Revolut username, e.g. oliver123" : null,
    paypal: form.paypal && !isValidHandle(handle(form.paypal)) ? "Use your PayPal.me name, e.g. olivern" : null,
    wise: form.wise && !isValidHandle(handle(form.wise)) ? "Use your Wise tag, e.g. olivern" : null,
    iban: form.iban && !isValidIban(form.iban) ? "That IBAN doesn't look right" : null,
  };
  const hasError = Object.values(errors).some(Boolean);

  const submit = () => {
    if (hasError) return;
    const opt = (v: string) => (v.trim() ? v.trim() : null);
    save.mutate(
      {
        revolut: form.revolut ? handle(form.revolut) : null,
        paypal: form.paypal ? handle(form.paypal) : null,
        wise: form.wise ? handle(form.wise) : null,
        iban: form.iban ? cleanIban(form.iban) : null,
        account_name: opt(form.account_name),
        note: opt(form.note),
      },
      { onSuccess: () => onOpenChange(false) },
    );
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[94dvh]">
        <div className="overflow-y-auto">
          <DrawerHeader className="text-left">
            <DrawerTitle>How friends pay you back</DrawerTitle>
            <DrawerDescription className="flex items-center gap-1.5">
              <Lock className="h-3 w-3" /> Only people on your trips can see this. Add any you use.
            </DrawerDescription>
          </DrawerHeader>

          <div className="space-y-4 px-4 pb-2">
            <Field label="Revolut" prefix="@" error={errors.revolut}>
              <Input className={inputCls} value={form.revolut} onChange={set("revolut")} onBlur={tidy("revolut")} placeholder="username" autoCapitalize="none" autoCorrect="off" />
            </Field>
            <Field label="PayPal" prefix="paypal.me/" error={errors.paypal}>
              <Input className={inputCls} value={form.paypal} onChange={set("paypal")} onBlur={tidy("paypal")} placeholder="name" autoCapitalize="none" autoCorrect="off" />
            </Field>
            <Field label="Wise" prefix="@" error={errors.wise}>
              <Input className={inputCls} value={form.wise} onChange={set("wise")} onBlur={tidy("wise")} placeholder="wisetag" autoCapitalize="none" autoCorrect="off" />
            </Field>
            <Field label="IBAN" error={errors.iban} hint="For bank transfers. Spaces are fine.">
              <Input className={cn(inputCls, "pl-3 uppercase")} value={form.iban} onChange={set("iban")} placeholder="AE07 0331 2345 6789 0123 456" autoCapitalize="characters" autoCorrect="off" />
            </Field>
            {form.iban && (
              <Field label="Account holder">
                <Input className={cn(inputCls, "pl-3")} value={form.account_name} onChange={set("account_name")} placeholder="Name on the account" maxLength={80} />
              </Field>
            )}
            <Field label="Anything else" hint="E.g. TWINT +41 79 123 45 67, or cash is fine.">
              <Input className={cn(inputCls, "pl-3")} value={form.note} onChange={set("note")} placeholder="Optional" maxLength={160} />
            </Field>
          </div>

          <div className="sticky bottom-0 border-t border-border bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3">
            <Button className="h-12 w-full rounded-xl bg-[#0D9488] text-[15px] font-semibold text-white hover:bg-[#0F766E]" disabled={hasError || save.isPending} onClick={submit}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
