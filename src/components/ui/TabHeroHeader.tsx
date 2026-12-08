import { type ReactNode } from "react";
import { BetaBadge } from "@/components/BetaBadge";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { STATUS_BAR_TEAL, useStatusBarHeader } from "@/lib/statusBar";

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
  subtitle?: string;
  pills?: HeroPill[];
  children?: ReactNode;
}

/** Height of the wordmark row below the clock, in px. */
const BAR = 48;

/**
 * Teal header at the top of the main tabs (phones only). It fills the top of
 * the screen and scrolls away with the page. Nothing is pinned to the top:
 * once it has gone, the page runs up under the clock, where iOS draws its
 * own soft status bar.
 */
export function TabHeroHeader({ title, subtitle, pills, children }: TabHeroHeaderProps) {
  const heroRef = useStatusBarHeader(STATUS_BAR_TEAL);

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

        {/* Wordmark and avatar, under the clock */}
        <div className="absolute inset-x-0 top-0 z-20" style={{ paddingTop: "var(--safe-top)" }}>
          <div className="relative flex items-center justify-center gap-2" style={{ height: BAR }}>
            <span className="text-[13px] font-extrabold tracking-[0.3em] uppercase text-white/70">
              JUNTO
            </span>
            <BetaBadge />
            <HeaderAvatar />
          </div>
        </div>

        <div
          className="relative z-10 flex flex-col"
          style={{
            paddingTop: `calc(var(--safe-top) + ${BAR + 4}px)`,
            paddingLeft: 22,
            paddingRight: 22,
            paddingBottom: 22,
          }}
        >
          <h1 className="text-[28px] font-bold text-white tracking-tight leading-[1.15]">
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

    </div>
  );
}
