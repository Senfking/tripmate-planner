import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Camera, Check, Coins, FileText, Globe2, Lock, ScanLine, Split, Users } from "lucide-react";
import { cn } from "@/lib/utils";

// Expense-first marketing surface for the public landing page.
// Visual language: light, typographic, neutral greys with a single teal
// accent; motion is CSS-only and disabled under prefers-reduced-motion.

const TEAL = "#0D9488";

/** Signature Junto teal button: gradient, inner top highlight and a soft teal glow. */
const TEAL_BUTTON =
  "bg-[linear-gradient(135deg,#14B8A6_0%,#0D9488_45%,#0F766E_100%)] text-white " +
  "shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_28px_-10px_rgba(13,148,136,0.75)] " +
  "transition-all hover:brightness-[1.06] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_14px_34px_-10px_rgba(13,148,136,0.85)]";

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

/* ───────────────────────────── Header ───────────────────────────── */

export function LandingHeader({ onStart }: { onStart: () => void }) {
  return (
    <header className="relative z-20 mx-auto flex max-w-6xl items-center justify-between px-5 pt-5 sm:px-8 sm:pt-7">
      <span className="bg-[linear-gradient(135deg,#0F766E,#14B8A6)] bg-clip-text text-[15px] font-extrabold uppercase tracking-[0.32em] text-transparent">Junto</span>
      <nav className="flex items-center gap-1.5 sm:gap-3">
        <Link to="/guides" className="hidden rounded-full px-3 py-2 text-[13.5px] font-medium text-[#475569] transition-colors hover:text-[#0f172a] sm:inline-flex">
          Field Guide
        </Link>
        <Link to="/ref" className="rounded-full px-3 py-2 text-[13.5px] font-medium text-[#475569] transition-colors hover:text-[#0f172a]">
          Log in
        </Link>
        <button
          onClick={onStart}
          className={cn("rounded-full px-4 py-2 text-[13.5px] font-semibold", TEAL_BUTTON)}
        >
          Get started
        </button>
      </nav>
    </header>
  );
}

/* ──────────────────────────── Scan demo ─────────────────────────── */

const RECEIPT_LINES = [
  { qty: 2, name: "Crab omelette", amount: "2,000.00", who: ["O", "N"] },
  { qty: 1, name: "Drunken noodles", amount: "350.00", who: ["N"] },
  { qty: 1, name: "Thai iced tea", amount: "60.00", who: ["O"] },
];

/** Phases: 0 scanning → 1 items appear → 2 split + balance. Loops. */
function useDemoPhase(reduced: boolean) {
  const [phase, setPhase] = useState(reduced ? 2 : 0);
  useEffect(() => {
    if (reduced) {
      setPhase(2);
      return;
    }
    const timings = [2400, 2600, 3600];
    let i = 0;
    let t: ReturnType<typeof setTimeout>;
    const step = () => {
      t = setTimeout(() => {
        i = (i + 1) % 3;
        setPhase(i);
        step();
      }, timings[i]);
    };
    setPhase(0);
    step();
    return () => clearTimeout(t);
  }, [reduced]);
  return phase;
}

function Avatar({ label, tone = "dark" }: { label: string; tone?: "dark" | "light" }) {
  return (
    <span
      className={cn(
        "flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold ring-2 ring-white",
        tone === "dark" ? "bg-[#0D9488] text-white" : "bg-[#e2e8f0] text-[#334155]",
      )}
    >
      {label}
    </span>
  );
}

export function ScanDemo() {
  const reduced = usePrefersReducedMotion();
  const phase = useDemoPhase(reduced);

  return (
    <div className="relative mx-auto w-full max-w-[360px]">
      {/* Device card */}
      <div className="relative overflow-hidden rounded-[28px] border border-[#e2e8f0] bg-white shadow-[0_30px_80px_-30px_rgba(15,23,42,0.35),0_8px_24px_-12px_rgba(15,23,42,0.12)]">
        <div className="flex items-center justify-between border-b border-[#f1f5f9] px-5 py-3.5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#94a3b8]">Bangkok trip</p>
            <p className="text-[14px] font-semibold text-[#0f172a]">Add expense</p>
          </div>
          <span className="flex items-center gap-1 rounded-full bg-[#f1f5f9] px-2 py-1 text-[10.5px] font-semibold text-[#475569]">
            <Camera className="h-3 w-3" /> Receipt
          </span>
        </div>

        <div className="space-y-3 p-4">
          {/* Receipt */}
          <div className="relative overflow-hidden rounded-xl border border-[#f1f5f9] bg-[#fcfbf8] px-4 py-3 font-mono text-[10.5px] leading-[1.55] text-[#334155]">
            <p className="text-center text-[11px] font-bold tracking-[0.2em] text-[#0f172a]">JAY FAI</p>
            <p className="text-center text-[9.5px] text-[#94a3b8]">30/11/2026 · 19:42</p>
            <div className="my-1.5 border-t border-dashed border-[#cbd5e1]" />
            {RECEIPT_LINES.map((l) => (
              <div key={l.name} className="flex justify-between">
                <span>{l.qty}× {l.name}</span>
                <span>{l.amount}</span>
              </div>
            ))}
            <div className="flex justify-between text-[#64748b]"><span>Service & VAT</span><span>426.57</span></div>
            <div className="my-1.5 border-t border-dashed border-[#cbd5e1]" />
            <div className="flex justify-between font-bold text-[#0f172a]"><span>TOTAL THB</span><span>2,836.57</span></div>

            {phase === 0 && (
              <div className="pointer-events-none absolute inset-x-0 h-10 rx-scan-laser">
                <div className="h-full w-full bg-gradient-to-b from-transparent via-[#14b8a6]/20 to-transparent" />
                <div className="absolute inset-x-0 top-1/2 h-px bg-[#14b8a6] shadow-[0_0_10px_2px_rgba(20,184,166,0.55)]" />
              </div>
            )}
          </div>

          {/* Extracted items */}
          <div className="min-h-[124px]">
            {phase === 0 ? (
              <div className="flex h-[124px] items-center justify-center gap-2 text-[12px] font-medium text-[#64748b]">
                <ScanLine className="h-4 w-4 animate-pulse" style={{ color: TEAL }} /> Reading every line…
              </div>
            ) : (
              <div className="space-y-1.5">
                {RECEIPT_LINES.map((l, i) => (
                  <div
                    key={l.name}
                    className="rx-fade-up flex items-center justify-between rounded-lg border border-[#f1f5f9] px-3 py-2"
                    style={{ animationDelay: `${i * 110}ms` }}
                  >
                    <span className="text-[12px] font-medium text-[#0f172a]">{l.qty}× {l.name}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-[11.5px] tabular-nums text-[#64748b]">{l.amount}</span>
                      <span className={cn("flex -space-x-1.5 transition-opacity duration-500", phase === 2 ? "opacity-100" : "opacity-0")}>
                        {l.who.map((w) => <Avatar key={w} label={w} tone={w === "O" ? "dark" : "light"} />)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Result */}
          <div
            className={cn(
              "flex items-center justify-between rounded-xl px-4 py-3 transition-all duration-500",
              phase === 2 ? "bg-[linear-gradient(135deg,#0F766E,#0D9488)] text-white" : "bg-[#f8fafc] text-[#94a3b8]",
            )}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] opacity-70">
                {phase === 2 ? "Natalia owes you" : "Split"}
              </p>
              <p className="text-[18px] font-bold tabular-nums leading-tight">
                {phase === 2 ? "THB 1,418.29" : "—"}
              </p>
            </div>
            <span
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-full transition-all duration-500",
                phase === 2 ? "scale-100 bg-white/20" : "scale-75 bg-[#e2e8f0]",
              )}
            >
              <Check className="h-4 w-4 text-white" strokeWidth={3} />
            </span>
          </div>
        </div>
      </div>

      {/* Floating detail chips (desktop) */}
      <div className="pointer-events-none absolute -left-48 top-14 hidden rounded-2xl border border-[#e2e8f0] bg-white/95 px-3.5 py-2.5 shadow-[0_12px_30px_-12px_rgba(15,23,42,0.25)] backdrop-blur lg:block">
        <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#94a3b8]">
          <Lock className="h-3 w-3" /> Rate locked
        </p>
        <p className="mt-0.5 text-[12.5px] font-semibold text-[#0f172a]">1 EUR = 36.92 THB · 30 Nov</p>
      </div>
      <div className="pointer-events-none absolute -right-44 bottom-8 hidden rounded-2xl border border-[#e2e8f0] bg-white/95 px-3.5 py-2.5 shadow-[0_12px_30px_-12px_rgba(15,23,42,0.25)] backdrop-blur lg:block">
        <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#94a3b8]">
          <Users className="h-3 w-3" /> Settle up
        </p>
        <p className="mt-0.5 text-[12.5px] font-semibold text-[#0f172a]">4 friends · 2 transfers</p>
      </div>
    </div>
  );
}

/* ────────────────────────────── Hero ────────────────────────────── */

export function ExpenseHero({ onStart }: { onStart: () => void }) {
  return (
    <section className="relative overflow-hidden bg-[#fafaf9]">
      {/* Quiet backdrop: faint grid + one soft teal glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.5]"
        style={{
          backgroundImage:
            "linear-gradient(#eef2f5 1px, transparent 1px), linear-gradient(90deg, #eef2f5 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(ellipse 80% 60% at 50% 30%, black 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 80% 60% at 50% 30%, black 30%, transparent 75%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 right-[-10%] h-[520px] w-[520px] rounded-full opacity-60 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(20,184,166,0.18) 0%, rgba(20,184,166,0) 65%)" }}
      />

      <LandingHeader onStart={onStart} />

      <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-12 sm:px-8 sm:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-8 lg:pb-28 lg:pt-20">
        <div className="rx-fade-up text-center lg:text-left">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#e2e8f0] bg-white px-3 py-1 text-[12px] font-medium text-[#475569]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: TEAL }} />
            Expenses for group trips
          </span>
          <h1 className="mt-5 text-[40px] font-bold leading-[1.02] tracking-[-0.035em] text-[#0f172a] sm:text-[56px] lg:text-[64px]">
            Split trip costs
            <br />
            <span style={{ color: TEAL }}>in seconds.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-[30rem] text-[16.5px] leading-relaxed text-[#475569] sm:text-[18px] lg:mx-0">
            Snap the receipt. Junto reads every line, splits it across the group in any currency, and keeps
            everyone’s balance exact. No spreadsheet, no awkward maths at the end.
          </p>
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
            <button
              onClick={onStart}
              className={cn("group inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-7 text-[15px] font-semibold sm:w-auto", TEAL_BUTTON)}
            >
              Start a trip, it’s free
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <a
              href="#how-it-works"
              className="inline-flex h-12 w-full items-center justify-center rounded-full border border-[#e2e8f0] bg-white px-6 text-[15px] font-semibold text-[#0f172a] transition-colors hover:border-[#cbd5e1] sm:w-auto"
            >
              See how it works
            </a>
          </div>
          <ul className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] text-[#64748b] lg:justify-start">
            {["Free for your group", "160+ currencies", "No app store needed"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5" style={{ color: TEAL }} strokeWidth={2.5} /> {t}
              </li>
            ))}
          </ul>
        </div>

        <div className="rx-fade-up" style={{ animationDelay: "120ms" }}>
          <ScanDemo />
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────── How it works ───────────────────────── */

const STEPS = [
  {
    n: "01",
    title: "Snap the receipt",
    body: "Photo, screenshot or PDF. Junto pulls out the merchant, date, total and every line item, in any language.",
    icon: Camera,
  },
  {
    n: "02",
    title: "Tap who had what",
    body: "Split equally, by amount, by percentage or item by item. Tax and service are shared fairly on their own.",
    icon: Split,
  },
  {
    n: "03",
    title: "Settle in a few transfers",
    body: "Junto nets everything out, so the whole group settles with the fewest possible payments.",
    icon: Coins,
  },
];

export function ExpenseHowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-6 border-t border-[#eef2f5] bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em]" style={{ color: TEAL }}>How it works</p>
          <h2 className="mt-3 text-[32px] font-bold leading-[1.1] tracking-[-0.025em] text-[#0f172a] sm:text-[42px]">
            From receipt to settled, without the spreadsheet.
          </h2>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.n} className="rounded-2xl border border-[#e2e8f0] bg-[#fcfcfd] p-6">
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#e2e8f0] bg-white">
                  <s.icon className="h-[18px] w-[18px] text-[#0f172a]" strokeWidth={1.75} />
                </span>
                <span className="font-mono text-[12px] font-semibold text-[#cbd5e1]">{s.n}</span>
              </div>
              <h3 className="mt-6 text-[18px] font-semibold tracking-[-0.01em] text-[#0f172a]">{s.title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[#64748b]">{s.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────── Why Junto ──────────────────────────── */

const FEATURES = [
  {
    icon: ScanLine,
    title: "Line-item splitting",
    body: "Not everyone had the lobster. Assign items to people and Junto does the arithmetic, tax and tip included.",
  },
  {
    icon: Globe2,
    title: "Any currency, rates that don’t move",
    body: "Log in baht, euros or dirhams. Each expense locks the exchange rate of its own day, so settled balances stay settled.",
  },
  {
    icon: Users,
    title: "Built for the whole group",
    body: "Everyone sees the same live balances. Invite with a link. Friends join from the browser, nothing to install.",
  },
  {
    icon: FileText,
    title: "The rest of the trip, too",
    body: "Flights, stays and tickets on one timeline, group decisions, and an AI planner when you want one.",
  },
];

export function ExpenseFeatures() {
  return (
    <section className="bg-[#fafaf9] py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em]" style={{ color: TEAL }}>Why Junto</p>
          <h2 className="mt-3 text-[32px] font-bold leading-[1.1] tracking-[-0.025em] text-[#0f172a] sm:text-[42px]">
            The fair way to share a trip.
          </h2>
        </div>
        <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-[#e2e8f0] bg-[#e2e8f0] sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="bg-white p-7">
              <f.icon className="h-5 w-5 text-[#0f172a]" strokeWidth={1.75} />
              <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.01em] text-[#0f172a]">{f.title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[#64748b]">{f.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ──────────────────────────── Final CTA ─────────────────────────── */

export function ExpenseFinalCTA({ onStart }: { onStart: () => void }) {
  return (
    <section className="relative overflow-hidden bg-[linear-gradient(135deg,#0B3B38_0%,#0F4C47_50%,#0B3B38_100%)] py-24 sm:py-32">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[620px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(45,212,191,0.22)_0%,rgba(45,212,191,0)_65%)]" />
      <div className="relative mx-auto max-w-3xl px-6 text-center">
        <h2 className="text-[36px] font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-[52px]">
          Your next trip, <span className="text-[#5eead4]">already settled.</span>
        </h2>
        <p className="mx-auto mt-5 max-w-md text-[16.5px] leading-relaxed text-white/65">
          Start a trip, invite your friends and log the first receipt in under a minute.
        </p>
        <button
          onClick={onStart}
          className="group mt-9 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-8 text-[15px] font-semibold text-[#0F766E] shadow-[0_12px_32px_-10px_rgba(0,0,0,0.45)] transition-transform hover:scale-[1.02]"
        >
          Start a trip, it’s free
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
    </section>
  );
}
