import { useState, useEffect, useSyncExternalStore } from "react";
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
import {
  applyPageBackground,
  getStatusBarHeaderColor,
  initialThemeColor,
  setThemeColor,
  statusBarColorFor,
  subscribeStatusBarHeader,
  STATUS_BAR_TEAL,
} from "@/lib/statusBar";

/**
 * Gives the status bar (behind the iPhone clock) the colour at the top of the
 * screen: the header that sits there (see useStatusBarHeader), or the route's
 * own colour. Sets theme-color, which older installs use, and renders the
 * invisible probe newer installs read (see src/lib/statusBar.ts). The probe is
 * replaced, not recoloured, when the colour changes: iOS keeps using the last
 * box it found until that box goes away.
 */
function StatusBarColor({ routeColor }: { routeColor: string }) {
  const headerColor = useSyncExternalStore(subscribeStatusBarHeader, getStatusBarHeaderColor, () => null);
  const color = headerColor ?? routeColor;

  useEffect(() => {
    const initial = initialThemeColor();
    return () => setThemeColor(initial);
  }, []);
  useEffect(() => setThemeColor(color), [color]);
  useEffect(() => applyPageBackground(routeColor), [routeColor]);

  return <div key={color} aria-hidden className="status-bar-probe md:hidden" style={{ backgroundColor: color }} />;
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

  // Hide mobile bottom nav on trip detail pages (was previously handled by routing outside AppLayout)
  const isTripPage = /^\/app\/trips\/[^/]+/.test(location.pathname) && location.pathname !== "/app/trips/new";

  // Global tabs use their own TabHeroHeader - hide the app header on mobile
  const globalTabPaths = ["/app/trips", "/app/trips/new", "/trips/new", "/app/decisions", "/app/itinerary", "/app/ideas", "/app/expenses"];
  const hideHeader = globalTabPaths.includes(location.pathname) || location.pathname === "/app/more" || isTripPage;

  // The colour behind the iPhone clock when no header claims it.
  const routeColor = hideHeader ? statusBarColorFor(location.pathname) : STATUS_BAR_TEAL;

  return (
    <SidebarProvider>
      <div className="flex min-h-dvh w-full bg-background">
        <StatusBarColor routeColor={routeColor} />
        <AppSidebar />
        {/* overflow-x-clip, not hidden: "hidden" makes this a scroll container,
            which stops sticky headers below it from sticking. */}
        <div className="flex flex-1 flex-col min-w-0 overflow-x-clip">
          {/* Desktop top header */}
          <DesktopHeader />

          {/* Mobile header - only on non-global-tab pages */}
          {!hideHeader && (
            <header
              className="sticky top-0 z-40 flex items-center px-4 text-white relative overflow-hidden border-b bg-gradient-primary md:hidden"
              style={{ paddingTop: "var(--safe-top)", height: "calc(var(--safe-top) + 52px)" }}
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
              {/* Switching tabs: the content below the tab header rises in
                  (index.css .page-in). Trip pages keep one key (they slide in
                  themselves), so moving between a trip's sections doesn't
                  remount them. */}
              <div
                key={isTripPage ? "trip" : location.pathname}
                className={`${isTripPage ? "" : "page-in"} w-full flex-1 flex flex-col`}
              >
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
