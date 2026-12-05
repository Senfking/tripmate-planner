import type { ElementType } from "react";
import { cn } from "@/lib/utils";

/**
 * A leading icon on a soft, colour-tinted rounded square. The colour says what
 * kind of thing the row is (flight, stay, food…), so the same kind always
 * reads the same across Expenses, Bookings and the trip home.
 * See "Icon tiles" in docs/DESIGN.md.
 */
export type IconTone =
  | "teal" | "sky" | "violet" | "orange" | "pink" | "indigo"
  | "emerald" | "amber" | "rose" | "slate";

const TONES: Record<IconTone, string> = {
  teal: "bg-teal-50 text-teal-700 ring-teal-600/15 dark:bg-teal-400/15 dark:text-teal-300",
  sky: "bg-sky-50 text-sky-600 ring-sky-500/15 dark:bg-sky-400/15 dark:text-sky-300",
  violet: "bg-violet-50 text-violet-600 ring-violet-500/15 dark:bg-violet-400/15 dark:text-violet-300",
  orange: "bg-orange-50 text-orange-600 ring-orange-500/15 dark:bg-orange-400/15 dark:text-orange-300",
  pink: "bg-pink-50 text-pink-600 ring-pink-500/15 dark:bg-pink-400/15 dark:text-pink-300",
  indigo: "bg-indigo-50 text-indigo-600 ring-indigo-500/15 dark:bg-indigo-400/15 dark:text-indigo-300",
  emerald: "bg-emerald-50 text-emerald-600 ring-emerald-500/15 dark:bg-emerald-400/15 dark:text-emerald-300",
  amber: "bg-amber-50 text-amber-600 ring-amber-500/20 dark:bg-amber-400/15 dark:text-amber-300",
  rose: "bg-rose-50 text-rose-600 ring-rose-500/15 dark:bg-rose-400/15 dark:text-rose-300",
  slate: "bg-slate-100 text-slate-600 ring-slate-500/10 dark:bg-slate-400/15 dark:text-slate-300",
};

const SIZES = {
  sm: { box: "h-8 w-8 rounded-[10px]", icon: "h-4 w-4" },
  md: { box: "h-10 w-10 rounded-xl", icon: "h-[18px] w-[18px]" },
  lg: { box: "h-11 w-11 rounded-[14px]", icon: "h-5 w-5" },
} as const;

interface IconTileProps {
  icon: ElementType;
  tone?: IconTone;
  size?: keyof typeof SIZES;
  className?: string;
}

export function IconTile({ icon: Icon, tone = "slate", size = "md", className }: IconTileProps) {
  const s = SIZES[size];
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center ring-1 ring-inset", s.box, TONES[tone], className)}
    >
      <Icon className={s.icon} strokeWidth={2} />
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
