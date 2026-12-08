import type { ElementType } from "react";
import { cn } from "@/lib/utils";

/**
 * A row's leading icon: the bare Lucide icon in one neutral ink, with no
 * tile, ring or background behind it. Kinds (flight, stay, food…) are told
 * apart by the glyph, not by colour: a screen of rainbow icons reads cheap.
 * Two tones keep a colour on purpose: teal for Junto's own actions (AI,
 * getting paid) and amber for something you still need to do.
 * The fixed-width slot keeps row text aligned. See "Row icons" in
 * docs/DESIGN.md.
 */
export type IconTone =
  | "teal" | "sky" | "violet" | "orange" | "pink" | "indigo"
  | "emerald" | "amber" | "rose" | "slate";

const INK = "text-slate-500 dark:text-slate-400";
const TONES: Record<IconTone, string> = {
  teal: "text-[#0D9488] dark:text-teal-400",
  amber: "text-amber-600 dark:text-amber-400",
  sky: INK,
  violet: INK,
  orange: INK,
  pink: INK,
  indigo: INK,
  emerald: INK,
  rose: INK,
  slate: INK,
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
      <Icon className={s.icon} strokeWidth={1.6} />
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
