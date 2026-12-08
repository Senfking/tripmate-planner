import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { STATUS_BAR_PAGE } from "@/lib/statusBar";

interface PageTopBarProps {
  /** Shown in the bar once the page has scrolled. */
  title: string;
  /** The page's background, which is also the status bar's colour here. */
  color?: string;
  onBack?: () => void;
  backLabel?: string;
}

/**
 * A bar pinned under the iPhone clock, for screens without a header of their
 * own (phones only). It is solid page colour, so content scrolling up slips
 * under it instead of under the clock, where iOS lays a soft gradient over
 * whatever is there. Once the page scrolls it shows the title and a hairline,
 * like an iOS navigation bar.
 */
export function PageTopBar({ title, color = STATUS_BAR_PAGE, onBack, backLabel = "Back" }: PageTopBarProps) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 6);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
    };
  }, []);

  return (
    <div className="sticky top-0 z-30 md:hidden" style={{ paddingTop: "var(--safe-top)", background: color }}>
      <div className="relative flex h-11 items-center justify-center px-14">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            className="absolute left-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-foreground/80 transition-colors active:bg-black/5"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={1.75} />
          </button>
        )}
        <span
          aria-hidden={!scrolled}
          className={`truncate text-[16px] font-semibold tracking-tight text-foreground transition-[opacity,transform] duration-300 ${scrolled ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}
          style={{ transitionTimingFunction: "var(--ease-arrive)" }}
        >
          {title}
        </span>
      </div>
      <div
        aria-hidden
        className={`absolute inset-x-0 bottom-0 h-px bg-border/70 transition-opacity duration-300 ${scrolled ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
