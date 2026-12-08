import { ArrowLeft } from "lucide-react";
import { STATUS_BAR_PAGE } from "@/lib/statusBar";

interface PageTopBarProps {
  /** For screen readers; the page shows its own title. */
  title: string;
  /** The page's background colour. */
  color?: string;
  onBack?: () => void;
  backLabel?: string;
}

/**
 * The top of a screen without a header of its own (phones only): room for
 * the iPhone clock and an optional back button. It scrolls away with the
 * page. Nothing is pinned to the top of the screen.
 */
export function PageTopBar({ title, color = STATUS_BAR_PAGE, onBack, backLabel = "Back" }: PageTopBarProps) {
  return (
    <div className="relative md:hidden" style={{ paddingTop: "var(--safe-top)", background: color }}>
      <div className="relative flex h-11 items-center px-1.5">
        <span className="sr-only">{title}</span>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            className="flex h-10 w-10 items-center justify-center rounded-full text-foreground/80 transition-colors active:bg-black/5"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={1.75} />
          </button>
        )}
      </div>
    </div>
  );
}
