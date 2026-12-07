import { useState, useEffect } from "react";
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
import { APP_SCROLL_ID } from "@/lib/appScroll";

/**
 * The solid strip at the top of the phone screen, under the iPhone clock.
 *
 * On phones the document never scrolls: AppLayout pins itself to the screen
 * and scrolls `#app-scroll`, which starts below this strip. So nothing ever
 * moves under the clock and iOS 26 has nothing to blur or tint there. The
 * strip is the screen's own light background (white on trip sections, the
 * page grey elsewhere) and 16px tall below the clock, enough to cover the
 * soft edge iOS draws just under the status bar.
 * In old installs that draw under the clock (white clock text), the part
 * behind the clock is teal so the time stays readable.
 * `scripts/ui-harness/status-bar.cjs` checks this on every main screen.
 */
function TopStrip({ color }: { color: string }) {
  return (
    <div aria-hidden className="app-shell-top md:hidden" style={{ backgroundColor: color }}>
      <div style={{ height: "env(safe-area-inset-top, 0px)", backgroundColor: STATUS_BAR_TEAL }} />
    </div>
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

  // Match the strip under the iPhone clock to the top of this screen.
  // See src/lib/statusBar.ts.
  const statusBarColor = statusBarColorFor(location.pathname);
  useEffect(() => applyStatusBarColor(statusBarColor), [statusBarColor]);

  // Phones: pin the document so only #app-scroll moves (see index.css).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("app-shell");
    return () => root.classList.remove("app-shell");
  }, []);

  // Hide mobile bottom nav on trip detail pages (was previously handled by routing outside AppLayout)
  const isTripPage = /^\/app\/trips\/[^/]+/.test(location.pathname) && location.pathname !== "/app/trips/new";

  // Global tabs use their own TabHeroHeader - hide the app header on mobile
  const globalTabPaths = ["/app/trips", "/app/trips/new", "/trips/new", "/app/decisions", "/app/itinerary", "/app/ideas", "/app/expenses"];
  const hideHeader = globalTabPaths.includes(location.pathname) || location.pathname === "/app/more" || isTripPage;

  return (
    <SidebarProvider>
      <div className="app-shell-root flex w-full bg-background md:min-h-dvh">
        <TopStrip color={statusBarColor} />
        <AppSidebar />
        {/* Phones: this box scrolls the page (see src/lib/appScroll.ts).
            Desktop: display: contents, so the window scrolls as before. */}
        <div id={APP_SCROLL_ID} className="app-scroll md:contents" style={{ backgroundColor: statusBarColor }}>
        {/* overflow-x-clip, not hidden: "hidden" makes this a scroll container,
            which stops sticky headers below it from sticking. */}
        <div className="app-column flex flex-1 flex-col min-w-0 overflow-x-clip">
          {/* Desktop top header */}
          <DesktopHeader />

          {/* Mobile header - only on non-global-tab pages */}
          {!hideHeader && (
            <header
              className="sticky top-0 z-40 flex h-[52px] items-center px-4 text-white relative overflow-hidden border-b bg-gradient-primary md:hidden"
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
        </div>

        {!isTripPage && <BottomNav />}
        <InstallPrompt />
        <FeedbackWidget />
        
      </div>
    </SidebarProvider>
  );
}
