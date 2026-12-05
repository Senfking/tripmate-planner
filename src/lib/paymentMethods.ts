/** Payment details a user shares with trip-mates for settling up. */
export type PaymentMethods = {
  user_id: string;
  revolut: string | null;
  paypal: string | null;
  wise: string | null;
  iban: string | null;
  account_name: string | null;
  note: string | null;
  updated_at?: string;
};

export type PaymentOption = {
  kind: "revolut" | "paypal" | "wise" | "iban" | "note";
  label: string;
  /** What the user sees (handle, formatted IBAN, note). */
  display: string;
  /** Deep link that opens the app/site, when there is one. */
  href?: string;
  /** Text to copy (IBAN, note). */
  copy?: string;
};

// Currencies PayPal.me accepts in a link amount ("…/25EUR").
const PAYPAL_CURRENCIES = new Set([
  "AUD", "BRL", "CAD", "CNY", "CZK", "DKK", "EUR", "HKD", "HUF", "ILS", "JPY", "MYR", "MXN",
  "TWD", "NZD", "NOK", "PHP", "PLN", "GBP", "SGD", "SEK", "CHF", "THB", "USD",
]);
// PayPal rejects decimals for these.
const PAYPAL_WHOLE_UNITS = new Set(["HUF", "JPY", "TWD"]);

/** "@oliver", "revolut.me/oliver", "https://paypal.me/oliver/10" -> "oliver". */
export function cleanHandle(raw: string): string {
  let v = raw.trim();
  v = v.replace(/^https?:\/\//i, "").replace(/^(www\.)?(revolut\.me|paypal\.me|paypal\.com\/paypalme|wise\.com\/pay\/me)\//i, "");
  v = v.split(/[/?#\s]/)[0] ?? "";
  return v.replace(/^@/, "");
}

export const isValidHandle = (v: string) => /^[A-Za-z0-9._-]{1,40}$/.test(v);

export function cleanIban(raw: string) {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/** Structure + ISO 7064 mod-97 checksum. */
export function isValidIban(raw: string) {
  const iban = cleanIban(raw);
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const n = ch >= "A" && ch <= "Z" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of n) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

export const formatIban = (iban: string) => cleanIban(iban).replace(/(.{4})/g, "$1 ").trim();

export function hasPaymentMethods(pm: PaymentMethods | null | undefined) {
  return !!pm && !!(pm.revolut || pm.paypal || pm.wise || pm.iban || pm.note);
}

/** Ordered options to pay `pm`'s owner `amount` in `currency`. */
export function paymentOptions(pm: PaymentMethods | null | undefined, amount: number, currency: string): PaymentOption[] {
  if (!pm) return [];
  const out: PaymentOption[] = [];
  const cur = currency.toUpperCase();
  if (pm.revolut) {
    out.push({ kind: "revolut", label: "Revolut", display: `@${pm.revolut}`, href: `https://revolut.me/${encodeURIComponent(pm.revolut)}` });
  }
  if (pm.paypal) {
    const value = PAYPAL_WHOLE_UNITS.has(cur) ? String(Math.round(amount)) : amount.toFixed(2);
    const amt = amount > 0 && PAYPAL_CURRENCIES.has(cur) ? `/${value}${cur}` : "";
    out.push({ kind: "paypal", label: "PayPal", display: `paypal.me/${pm.paypal}`, href: `https://paypal.me/${encodeURIComponent(pm.paypal)}${amt}` });
  }
  if (pm.wise) {
    out.push({ kind: "wise", label: "Wise", display: `@${pm.wise}`, href: `https://wise.com/pay/me/${encodeURIComponent(pm.wise)}` });
  }
  if (pm.iban) {
    out.push({
      kind: "iban",
      label: pm.account_name ? `Bank · ${pm.account_name}` : "Bank transfer",
      display: formatIban(pm.iban),
      copy: cleanIban(pm.iban),
    });
  }
  if (pm.note) out.push({ kind: "note", label: "Other", display: pm.note, copy: pm.note });
  return out;
}
