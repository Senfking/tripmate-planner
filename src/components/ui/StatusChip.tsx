import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The one chip style: a quiet grey pill with the text in ink. Status is a
 * small dot in front, never a coloured fill, border or icon, so a screen
 * full of chips stays calm. See "Chips" in docs/DESIGN.md.
 *
 *   <StatusChip>4 nights</StatusChip>
 *   <StatusChip tone="attention">1 to do</StatusChip>
 *   <StatusChip tone="live" onDark>Live</StatusChip>
 */
export type ChipTone = "neutral" | "accent" | "attention" | "positive" | "critical" | "live";

const DOT: Record<Exclude<ChipTone, "neutral">, string> = {
  accent: "bg-[#0D9488]",
  attention: "bg-amber-500",
  positive: "bg-emerald-500",
  critical: "bg-red-500",
  live: "bg-red-500",
};

interface StatusChipProps {
  children: ReactNode;
  tone?: ChipTone;
  /** On photos: dark frosted glass, readable on bright and dark images alike. */
  onDark?: boolean;
  size?: "sm" | "md";
  className?: string;
}

export function StatusChip({ children, tone = "neutral", onDark = false, size = "sm", className }: StatusChipProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-medium leading-none",
        size === "sm" ? "h-[22px] px-2 text-[11px]" : "h-7 px-2.5 text-[12px]",
        onDark
          ? "bg-black/35 text-white backdrop-blur-md"
          : "bg-foreground/[0.055] text-foreground/75",
        className,
      )}
    >
      {tone !== "neutral" && (
        <span aria-hidden className="relative inline-flex h-1.5 w-1.5">
          {tone === "live" && (
            <span className={cn("absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping", DOT[tone])} />
          )}
          <span className={cn("relative h-1.5 w-1.5 rounded-full", DOT[tone])} />
        </span>
      )}
      {children}
    </span>
  );
}
