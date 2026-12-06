import type { ElementType } from "react";
import { cn } from "@/lib/utils";

/**
 * A row's leading icon: the bare Lucide icon in its kind's colour, with no
 * tile, ring or background behind it. The colour says what kind of thing the
 * row is (flight, stay, food…), the same across Expenses, Bookings and the
 * trip home. The fixed-width slot keeps row text aligned.
 * See "Row icons" in docs/DESIGN.md.
 */
export type IconTone =
  | "teal" | "sky" | "violet" | "orange" | "pink" | "indigo"
  | "emerald" | "amber" | "rose" | "slate";

const TONES: Record<IconTone, string> = {
  teal: "text-teal-600 dark:text-teal-400",
  sky: "text-sky-500 dark:text-sky-400",
  violet: "text-violet-500 dark:text-violet-400",
  orange: "text-orange-500 dark:text-orange-400",
  pink: "text-pink-500 dark:text-pink-400",
  indigo: "text-indigo-500 dark:text-indigo-400",
  emerald: "text-emerald-600 dark:text-emerald-400",
  amber: "text-amber-500 dark:text-amber-400",
  rose: "text-rose-500 dark:text-rose-400",
  slate: "text-slate-400 dark:text-slate-400",
};

const SIZES = {
  sm: { slot: "w-6", icon: "h-[18px] w-[18px]" },
  md: { slot: "w-7", icon: "h-[22px] w-[22px]" },
  lg: { slot: "w-8", icon: "h-6 w-6" },
} as const;

interface RowIconProps {
  icon: ElementType;
  tone?: IconTone;
  size?: keyof typeof SIZES;
  className?: string;
}

export function RowIcon({ icon: Icon, tone = "slate", size = "md", className }: RowIconProps) {
  const s = SIZES[size];
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center", s.slot, TONES[tone], className)}>
      <Icon className={s.icon} strokeWidth={1.75} />
    </span>
  );
}

/** Tone for a booking type (attachments.type). */
export function bookingTone(type: string | null | undefined): IconTone {
  switch (type) {
    case "flight":
    case "transport":
      return "sky";
    case "hotel":
      return "violet";
    case "activity":
      return "pink";
    case "visa":
      return "emerald";
    case "insurance":
      return "rose";
    case "payment":
      return "amber";
    default:
      return "slate";
  }
}
