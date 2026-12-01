import { ArrowLeftRight, Car, Hotel, MoreHorizontal, ShoppingBag, Ticket, Utensils, type LucideIcon } from "lucide-react";

export type ExpenseCategoryMeta = {
  value: string;
  label: string;
  icon: LucideIcon;
  /** Category colour (kept for reference; charts use CATEGORY_SCALE by rank). */
  color: string;
  /** Soft background for icon chips. */
  soft: string;
};

export const EXPENSE_CATEGORIES: ExpenseCategoryMeta[] = [
  { value: "food", label: "Food & drink", icon: Utensils, color: "#F97316", soft: "rgba(249,115,22,0.12)" },
  { value: "accommodation", label: "Stay", icon: Hotel, color: "#0EA5E9", soft: "rgba(14,165,233,0.12)" },
  { value: "transport", label: "Transport", icon: Car, color: "#8B5CF6", soft: "rgba(139,92,246,0.12)" },
  { value: "activities", label: "Activities", icon: Ticket, color: "#10B981", soft: "rgba(16,185,129,0.12)" },
  { value: "shopping", label: "Shopping", icon: ShoppingBag, color: "#EC4899", soft: "rgba(236,72,153,0.12)" },
  { value: "other", label: "Other", icon: MoreHorizontal, color: "#64748B", soft: "rgba(100,116,139,0.12)" },
  { value: "settlement", label: "Settlement", icon: ArrowLeftRight, color: "#0D9488", soft: "rgba(13,148,136,0.12)" },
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

/** Single-hue scale for charts: biggest category darkest. Keeps analytics calm. */
export const CATEGORY_SCALE = ["#0F766E", "#14B8A6", "#5EEAD4", "#94A3B8", "#CBD5E1", "#E2E8F0"];
