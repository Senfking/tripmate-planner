import { useState, useEffect, useRef } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { DesktopHeader } from "@/components/DesktopHeader";
import { BottomNav } from "@/components/BottomNav";
import { InstallPrompt } from "@/components/InstallPrompt";
import { PullToRefresh } from "@/components/PullToRefresh";
import { FeedbackWidget } from "@/components/FeedbackWidget";

import { BetaBadge } from "@/components/BetaBadge";
import { useAuth } from "@/contexts/AuthContext";
import { applyStatusBarColor, statusBarColorFor, STATUS_BAR_TEAL } from "@/lib/statusBar";

/**
 * Keeps iOS 26's blur off the top of the home-screen app.
 *
 * iOS looks at the top centre of the page, 4px down. If the topmost element
 * there is a pinned (fixed or sticky), opaque, full-width box taller than
 * 10px, it paints the status bar in that box's colour with a clean edge.
 * Otherwise it blurs the top ~105pt of the page. `theme-color` is ignored.
 * `scripts/ui-harness/status-bar.cjs` checks every main screen against this.
 *
 * Two strips, pointer-events off, phones only:
 * - Under the clock (only has height in installs that draw under the clock,
 *   where the clock text is white): teal, so the time stays readable.
 * - Below that, 12px in the colour of whatever is at the top of the screen:
 *   teal while a `data-status-bar-hero` header is under it, otherwise the
 *   screen's own colour (white on trip sections, the page grey elsewhere).
 *   So the top reads as part of the app, never as a separate band.
 * Never give these a backdrop-filter or transparency: iOS then blurs again.
 */
function StatusBarShield({ baseColor }: { baseColor: string }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [overHero, setOverHero] = useState(false);

  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const strip = stripRef.current?.getBoundingClientRect();
      if (!strip) return;
      let over = false;
      document.querySelectorAll<HTMLElement>("[data-status-bar-hero]").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.top <= strip.top + 1 && r.bottom >= strip.bottom) over = true;
      });
      setOverHero(over);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // Heroes appear after their data loads.
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
    };
  }, []);

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-[45] md:hidden"
        style={{ height: "env(safe-area-inset-top, 0px)", backgroundColor: STATUS_BAR_TEAL }}
      />
      <div
        ref={stripRef}
        aria-hidden
        className="pointer-events-none fixed inset-x-0 z-[45] h-3 md:hidden"
        style={{ top: "env(safe-area-inset-top, 0px)", backgroundColor: overHero ? STATUS_BAR_TEAL : baseColor }}
      />
    </>
  );
}

function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [showBackOnline, setShowBackOnline] = useState(false);

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => {
      setIsOffline(false);
      setShowBackOnline(true);
      setTimeout(() => setShowBackOnline(false), 2000);
    };
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  if (!isOffline && !showBackOnline) return null;

  return (
    <div
      className="w-full text-center text-[13px] text-white py-1.5 transition-all duration-300"
      style={{ backgroundColor: "#1e293b" }}
    >
      {isOffline ? "You're offline" : "Back online"}
    </div>
  );
}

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
      className="ml-auto relative z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/20 transition-colors hover:bg-white/30 overflow-hidden"
    >
      {profile?.avatar_url ? (
        <img
          src={profile.avatar_url}
          alt="Profile"
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="text-white text-sm font-semibold">{initials}</span>
      )}
    </Link>
  );
}

export function AppLayout() {
  const location = useLocation();

  // Match the strip behind the iPhone clock to the top of this screen.
  // See src/lib/statusBar.ts.
  const statusBarColor = statusBarColorFor(location.pathname);
  useEffect(() => applyStatusBarColor(statusBarColor), [statusBarColor]);

  // Hide mobile bottom nav on trip detail pages (was previously handled by routing outside AppLayout)
  const isTripPage = /^\/app\/trips\/[^/]+/.test(location.pathname) && location.pathname !== "/app/trips/new";

  // Global tabs use their own TabHeroHeader - hide the app header on mobile
  const globalTabPaths = ["/app/trips", "/app/trips/new", "/trips/new", "/app/decisions", "/app/itinerary", "/app/ideas", "/app/expenses"];
  const hideHeader = globalTabPaths.includes(location.pathname) || location.pathname === "/app/more" || isTripPage;

  return (
    <SidebarProvider>
      <div className="flex min-h-dvh w-full bg-background">
        <StatusBarShield baseColor={statusBarColor} />
        <AppSidebar />
        {/* overflow-x-clip, not hidden: "hidden" makes this a scroll container,
            which stops sticky headers below it from sticking. */}
        <div className="flex flex-1 flex-col min-w-0 overflow-x-clip">
          {/* Desktop top header */}
          <DesktopHeader />

          {/* Mobile header - only on non-global-tab pages */}
          {!hideHeader && (
            <header
              data-status-bar-hero
              className="sticky top-0 z-40 flex h-[52px] items-center px-4 text-white relative overflow-hidden border-b bg-gradient-primary md:hidden"
              style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
            >
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    "linear-gradient(105deg, transparent 40%, rgba(255,255,255,0.07) 50%, transparent 60%)",
                }}
              />

              <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-2 pointer-events-auto">
                <span
                  className="text-white font-bold"
                  style={{ fontSize: 18, letterSpacing: "0.18em" }}
                >
                  JUNTO
                </span>
                <BetaBadge />
              </div>

              <HeaderAvatar />
            </header>
          )}

          <OfflineBanner />

          <main className="flex-1 flex flex-col pb-24 md:pb-0">
            <PullToRefresh>
              <div className="animate-fade-in w-full flex-1 flex flex-col">
                <Outlet />
              </div>
            </PullToRefresh>
          </main>
        </div>

        {!isTripPage && <BottomNav />}
        <InstallPrompt />
        <FeedbackWidget />
        
      </div>
    </SidebarProvider>
  );
}
