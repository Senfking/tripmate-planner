import { useEffect, useState } from "react";
import { Camera, Check, FileText, ImageUp, RefreshCw, Sparkles, TriangleAlert, WifiOff, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** "unread": photo kept but not read (no signal). It uploads with the expense. */
export type ScanState = "idle" | "scanning" | "done" | "error" | "unread";

const STEPS = ["Uploading", "Reading text", "Finding items", "Checking totals"];
// Rough timings of a typical scan; the last step holds until the result lands.
const STEP_AT_MS = [0, 700, 1900, 3400];

type Props = {
  state: ScanState;
  previewUrl: string | null;
  summary: string | null;
  errorMessage: string | null;
  onCamera: () => void;
  onUpload: () => void;
  onRemove: () => void;
  /** Offered in the "unread" state once there is signal again. */
  onReadNow?: () => void;
};

function Thumb({ previewUrl, className }: { previewUrl: string | null; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {previewUrl ? (
        <img src={previewUrl} alt="Receipt" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground">
          <FileText className="h-6 w-6" />
          <span className="text-[10px] font-semibold tracking-wide">PDF</span>
        </div>
      )}
    </div>
  );
}

export function ReceiptScanPanel({ state, previewUrl, summary, errorMessage, onCamera, onUpload, onRemove, onReadNow }: Props) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (state !== "scanning") return;
    setStep(0);
    const timers = STEP_AT_MS.slice(1).map((ms, i) => setTimeout(() => setStep(i + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, [state]);

  if (state === "scanning") {
    return (
      <div className="rx-panel-in overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B3B38] via-[#0D5D57] to-[#0E7490] p-4 text-white shadow-lg">
        <div className="flex gap-4">
          {/* Viewfinder */}
          <div className="relative h-40 w-28 shrink-0">
            <Thumb previewUrl={previewUrl} className="h-full w-full rounded-xl opacity-90" />
            <div className="pointer-events-none absolute inset-0 rounded-xl bg-[#0D9488]/10" />
            {(["left-0 top-0 border-l-2 border-t-2 rounded-tl-xl", "right-0 top-0 border-r-2 border-t-2 rounded-tr-xl", "left-0 bottom-0 border-l-2 border-b-2 rounded-bl-xl", "right-0 bottom-0 border-r-2 border-b-2 rounded-br-xl"] as const).map((pos) => (
              <span key={pos} className={cn("absolute h-5 w-5 border-white rx-viewfinder", pos)} />
            ))}
            {/* Laser is clipped to the receipt image so it never sweeps past it. */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
              <div className="absolute inset-x-0 h-10 rx-scan-laser">
                <div className="h-full w-full bg-gradient-to-b from-transparent via-[#5EEAD4]/45 to-transparent" />
                <div className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-[#99F6E4] shadow-[0_0_10px_2px_rgba(94,234,212,0.7)]" />
              </div>
            </div>
          </div>

          {/* Progress */}
          <div className="flex min-w-0 flex-1 flex-col justify-center">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-white/75">
              <Sparkles className="h-3.5 w-3.5 animate-pulse" /> Junto AI
            </div>
            <p className="mt-0.5 text-[17px] font-semibold leading-tight">Reading your receipt</p>
            <ol className="mt-3 space-y-2">
              {STEPS.map((label, i) => {
                const done = i < step;
                const active = i === step;
                return (
                  <li
                    key={label}
                    className={cn(
                      "flex items-center gap-2 text-[13px] transition-all duration-500",
                      done ? "text-white" : active ? "text-white" : "text-white/40",
                    )}
                    style={{ transitionDelay: `${i * 40}ms` }}
                  >
                    <span
                      className={cn(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded-full transition-all duration-300",
                        done ? "bg-[#5EEAD4] scale-100" : active ? "border-2 border-white/80 border-t-transparent animate-spin" : "border border-white/30",
                      )}
                    >
                      {done && <Check className="h-2.5 w-2.5 text-[#0B3B38] rx-pop-in" strokeWidth={3.5} />}
                    </span>
                    {label}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    );
  }

  if (state === "unread") {
    return (
      <div className="rx-done-in flex items-center gap-3 rounded-2xl border border-border bg-card p-2.5 pr-1.5">
        <Thumb previewUrl={previewUrl} className="h-14 w-11 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[14px] font-semibold text-foreground">
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            Photo saved
          </p>
          <p className="text-[12px] leading-snug text-muted-foreground">
            {onReadNow ? "You're back online." : "No signal to read it. Enter the amount below."}
          </p>
        </div>
        {onReadNow && (
          <button
            type="button"
            onClick={onReadNow}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-[#0D9488] transition-colors hover:bg-[#0D9488]/10 active:scale-95"
          >
            <Sparkles className="h-4 w-4" /> Read it
          </button>
        )}
        <button type="button" onClick={onRemove} className="rounded-full p-2.5 text-muted-foreground transition-colors hover:bg-muted active:scale-95" aria-label="Remove receipt">
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  if (state === "done") {
    return (
      <div className="rx-done-in flex items-center gap-3 rounded-2xl border border-[#0D9488]/25 bg-gradient-to-r from-[#0D9488]/[0.08] to-transparent p-2.5 pr-1.5">
        <Thumb previewUrl={previewUrl} className="h-14 w-11 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[14px] font-semibold text-foreground">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#0D9488]">
              <Check className="h-2.5 w-2.5 text-white rx-pop-in" strokeWidth={3.5} />
            </span>
            Receipt scanned
          </p>
          <p className="truncate text-[12px] text-muted-foreground">{summary} · review below</p>
        </div>
        <button type="button" onClick={onUpload} className="rounded-full p-2.5 text-muted-foreground transition-colors hover:bg-muted active:scale-95" aria-label="Scan another receipt">
          <RefreshCw className="h-4 w-4" />
        </button>
        <button type="button" onClick={onRemove} className="rounded-full p-2.5 text-muted-foreground transition-colors hover:bg-muted active:scale-95" aria-label="Remove receipt">
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className={cn("relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0D9488] to-[#0E7490] p-4 text-white shadow-md", state === "error" && "rx-shake")}>
      {/* soft light blobs */}
      <div className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-white/10 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-16 left-6 h-32 w-32 rounded-full bg-[#5EEAD4]/20 blur-2xl" />

      <div className="relative flex items-center gap-1.5 text-[12px] font-medium text-white/80">
        <Sparkles className="h-3.5 w-3.5" /> Junto AI
      </div>
      {state === "error" ? (
        <p className="relative mt-1 flex items-start gap-2 text-[14px] font-medium leading-snug">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-200" />
          {errorMessage}
        </p>
      ) : (
        <>
          <p className="relative mt-1 text-[17px] font-semibold leading-snug">Snap the receipt. We'll do the rest.</p>
          <p className="relative mt-0.5 text-[12px] text-white/75">Amount, date, merchant and every line item.</p>
        </>
      )}
      <div className="relative mt-3.5 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onCamera}
          className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white text-[14px] font-semibold text-[#0D9488] shadow-sm transition-transform active:scale-[0.97]"
        >
          <Camera className="h-[18px] w-[18px]" /> {state === "error" ? "Try again" : "Take photo"}
        </button>
        <button
          type="button"
          onClick={onUpload}
          className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/15 text-[14px] font-semibold text-white ring-1 ring-inset ring-white/30 transition-transform active:scale-[0.97]"
        >
          <ImageUp className="h-[18px] w-[18px]" /> Upload
        </button>
      </div>
    </div>
  );
}
