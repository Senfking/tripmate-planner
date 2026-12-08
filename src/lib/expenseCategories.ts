import { ArrowLeftRight, Car, Hotel, Receipt, ShoppingBag, Ticket, Utensils, type LucideIcon } from "lucide-react";

import type { IconTone } from "@/components/ui/RowIcon";

export type ExpenseCategoryMeta = {
  value: string;
  label: string;
  icon: LucideIcon;
  /** Row icon tone (see RowIcon: every tone but teal and amber renders in neutral ink). */
  tone: IconTone;
  /** Colour in the spending bar and its legend. */
  color: string;
};

// Row icons are one neutral ink; colour lives only in the spending bar.
// The bar uses a muted palette at similar lightness so it reads as one
// family (no neon), yet neighbouring categories stay easy to tell apart.
export const EXPENSE_CATEGORIES: ExpenseCategoryMeta[] = [
  { value: "food", label: "Food & drink", icon: Utensils, tone: "orange", color: "#C98B62" },
  { value: "accommodation", label: "Stay", icon: Hotel, tone: "violet", color: "#2F6F73" },
  { value: "transport", label: "Transport", icon: Car, tone: "sky", color: "#6E8FB3" },
  { value: "activities", label: "Activities", icon: Ticket, tone: "pink", color: "#A982A0" },
  { value: "shopping", label: "Shopping", icon: ShoppingBag, tone: "indigo", color: "#8E8CB8" },
  { value: "other", label: "Other", icon: Receipt, tone: "slate", color: "#A8A29E" },
  { value: "settlement", label: "Settlement", icon: ArrowLeftRight, tone: "teal", color: "#94A3B8" },
];

const BY_VALUE = new Map(EXPENSE_CATEGORIES.map((c) => [c.value, c]));

/** Category metadata; tolerant of legacy values like "food & drink". */
export function categoryMeta(value: string | null | undefined): ExpenseCategoryMeta {
  const v = (value ?? "").toLowerCase().trim();
  if (BY_VALUE.has(v)) return BY_VALUE.get(v)!;
  if (v.startsWith("food") || v.includes("drink") || v.includes("restaurant")) return BY_VALUE.get("food")!;
  if (v.includes("hotel") || v.includes("stay") || v.includes("lodg")) return BY_VALUE.get("accommodation")!;
  return BY_VALUE.get("other")!;
}
