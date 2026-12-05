import { ArrowLeftRight, Car, Hotel, MoreHorizontal, ShoppingBag, Ticket, Utensils, type LucideIcon } from "lucide-react";

import type { IconTone } from "@/components/ui/IconTile";

export type ExpenseCategoryMeta = {
  value: string;
  label: string;
  icon: LucideIcon;
  /** Tint of the row's icon tile (see IconTile). */
  tone: IconTone;
  /** Same hue as the tile, for the spending bar and its legend. */
  color: string;
};

// One hue per category, shared by the row icon tile and the spending bar, so
// "violet" always means a stay and "orange" always means food.
export const EXPENSE_CATEGORIES: ExpenseCategoryMeta[] = [
  { value: "food", label: "Food & drink", icon: Utensils, tone: "orange", color: "#F97316" },
  { value: "accommodation", label: "Stay", icon: Hotel, tone: "violet", color: "#8B5CF6" },
  { value: "transport", label: "Transport", icon: Car, tone: "sky", color: "#0EA5E9" },
  { value: "activities", label: "Activities", icon: Ticket, tone: "pink", color: "#EC4899" },
  { value: "shopping", label: "Shopping", icon: ShoppingBag, tone: "indigo", color: "#6366F1" },
  { value: "other", label: "Other", icon: MoreHorizontal, tone: "slate", color: "#94A3B8" },
  { value: "settlement", label: "Settlement", icon: ArrowLeftRight, tone: "teal", color: "#14B8A6" },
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
