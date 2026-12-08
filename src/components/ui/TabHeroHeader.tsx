import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { BetaBadge } from "@/components/BetaBadge";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { safeAreaTop, STATUS_BAR_TEAL, useStatusBarHeader } from "@/lib/statusBar";

function HeaderAvatar() {
  const { profile, user } = useAuth();

  const initials = (() => {
    if (profile?.display_name) return profile.display_name.charAt(0).toUpperCase();
    if (user?.email) return user.email.charAt(0).toUpperCase();
    return "?";
  })();

  return (
    <Link
      to="/app/more"
      aria-label="Profile and settings"
      className="absolute right-[18px] top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full bg-white/20 ring-[1.5px] ring-white/30 transition-transform active:scale-95"
      style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.15)" }}
    >
      {profile?.avatar_url ? (
        <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="text-white text-xs font-semibold">{initials}</span>
      )}
    </Link>
  );
}

export interface HeroPill {
  icon?: ReactNode;
  label: string;
  onClick?: () => void;
  to?: string;
}

interface TabHeroHeaderProps {
  title: string;
  /** Title in the bar once the big title has scrolled under it. Defaults to `title`. */
  compactTitle?: string;
  subtitle?: string;
  pills?: HeroPill[];
  children?: ReactNode;
}

/** Height of the bar below the clock, in px. */
const BAR = 48;
/** Scroll distance over which the bar fills in with solid teal. */
const FILL = 28;

/**
 * Teal header at the top of the main tabs (phones only), built like an iOS
 * large-title screen.
 *
 * A bar is pinned under the iPhone clock: the JUNTO wordmark and the avatar.
 * At the top of the page it is clear and the header shows through it. As the
 * page scrolls it fills in with flat STATUS_BAR_TEAL, the exact colour iOS
 * gives the status bar, and once the big title has slid under it, the bar
 * shows the title instead of the wordmark.
 *
 * So behind the clock there is only ever that one flat teal: iOS lays a soft
 * gradient in the status bar's colour over the top of the screen, and over
 * the same flat colour it can't be seen. The header's own colour depth (the
 * lighter teal and cyan glow) sits in its lower half, away from the clock.
 */
export function TabHeroHeader({ title, compactTitle, subtitle, pills, children }: TabHeroHeaderProps) {
  const [hero, setHero] = useState<HTMLDivElement | null>(null);
  const statusBarRef = useStatusBarHeader(STATUS_BAR_TEAL, true);
  const heroRef = useCallback((el: HTMLDivElement | null) => {
    setHero(el);
    statusBarRef(el);
  }, [statusBarRef]);
  const fillRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [titleUnder, setTitleUnder] = useState(false);
  const [headerGone, setHeaderGone] = useState(false);

  useEffect(() => {
    if (!hero) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const barBottom = safeAreaTop() + BAR;
      const fill = Math.max(0, Math.min(1, window.scrollY / FILL));
      if (fillRef.current) fillRef.current.style.opacity = String(fill);
      const h1 = titleRef.current?.getBoundingClientRect();
      setTitleUnder(!!h1 && h1.bottom < barBottom + 2);
      setHeaderGone(hero.getBoundingClientRect().bottom < barBottom + 28);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    resize?.observe(hero);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      resize?.disconnect();
    };
  }, [hero]);

  return (
    <div className="tab-hero relative md:hidden">
      {/* Teal above the header, seen when the page is pulled down past the top */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-full h-screen"
        style={{ background: STATUS_BAR_TEAL }}
      />

      <div
        ref={heroRef}
        className="relative w-full overflow-hidden rounded-b-[28px]"
        style={{
          // Flat status-bar teal at the top; the lighter teal and cyan bloom
          // only from the lower half.
          background: [
            "radial-gradient(120% 95% at 100% 100%, rgba(8, 145, 178, 0.85) 0%, rgba(8, 145, 178, 0) 62%)",
            "radial-gradient(95% 85% at 0% 100%, rgba(13, 148, 136, 0.95) 0%, rgba(13, 148, 136, 0) 64%)",
            STATUS_BAR_TEAL,
          ].join(", "),
          boxShadow: "0 12px 32px -14px rgba(15, 118, 110, 0.55)",
        }}
      >
        {/* Soft light drifting slowly along the bottom of the header */}
        <div aria-hidden className="tab-hero-glow pointer-events-none absolute inset-0" />

        <div
          className="relative z-10 flex flex-col"
          style={{
            paddingTop: `calc(var(--safe-top) + ${BAR + 4}px)`,
            paddingLeft: 22,
            paddingRight: 22,
            paddingBottom: 22,
          }}
        >
          <h1 ref={titleRef} className="text-[28px] font-bold text-white tracking-tight leading-[1.15]">
            {title}
          </h1>

          {subtitle && (
            <p className="text-[13.5px] text-white/70 font-normal mt-1">{subtitle}</p>
          )}

          {pills && pills.length > 0 && (
            <div className="flex items-center gap-1.5 mt-3.5 flex-wrap">
              {pills.map((pill, i) => {
                const inner = (
                  <span
                    key={i}
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold text-white/90 ${pill.onClick || pill.to ? "cursor-pointer active:opacity-80 transition-transform" : ""}`}
                    style={{
                      background: "rgba(255,255,255,0.12)",
                      backdropFilter: "blur(8px)",
                      WebkitBackdropFilter: "blur(8px)",
                      border: "1px solid rgba(255,255,255,0.18)",
                      borderRadius: 20,
                      paddingLeft: 10,
                      paddingRight: 10,
                      paddingTop: 5,
                      paddingBottom: 5,
                    }}
                    onClick={pill.onClick}
                  >
                    {pill.icon}
                    {pill.label}
                  </span>
                );
                if (pill.to) return <Link key={i} to={pill.to}>{inner}</Link>;
                return inner;
              })}
            </div>
          )}

          {/* Custom content area - per-tab functionality */}
          {children}
        </div>
      </div>

      {/* The bar pinned under the clock. Clear at the top of the page, solid
          teal once the page scrolls. */}
      <div className="fixed inset-x-0 top-0 z-40" style={{ paddingTop: "var(--safe-top)" }}>
        {/* Once the header has gone, the bar rounds off and lifts, echoing
            the header's shape. Until then it is square and flat, so where it
            meets the header there is no edge. */}
        <div
          ref={fillRef}
          aria-hidden
          className="absolute inset-0 transition-[border-radius,box-shadow] duration-300"
          style={{
            background: STATUS_BAR_TEAL,
            opacity: 0,
            borderBottomLeftRadius: headerGone ? 22 : 0,
            borderBottomRightRadius: headerGone ? 22 : 0,
            boxShadow: headerGone ? "0 10px 28px -14px rgba(15, 118, 110, 0.7)" : "none",
            transitionTimingFunction: "var(--ease-arrive)",
          }}
        />
        <div className="relative flex items-center justify-center" style={{ height: BAR }}>
          <div
            className={`absolute inset-0 flex items-center justify-center gap-2 transition-[opacity,transform] duration-300 ${titleUnder ? "pointer-events-none -translate-y-1 opacity-0" : "translate-y-0 opacity-100"}`}
            style={{ transitionTimingFunction: "var(--ease-arrive)" }}
          >
            <span className="text-[13px] font-extrabold tracking-[0.3em] uppercase text-white/70">
              JUNTO
            </span>
            <BetaBadge />
          </div>
          <span
            aria-hidden={!titleUnder}
            className={`max-w-[60%] truncate text-[16px] font-semibold tracking-tight text-white transition-[opacity,transform] duration-300 ${titleUnder ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}
            style={{ transitionTimingFunction: "var(--ease-arrive)" }}
          >
            {compactTitle ?? title}
          </span>
          <HeaderAvatar />
        </div>
      </div>
    </div>
  );
}
