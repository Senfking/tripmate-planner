// The colour behind the iPhone clock (the status bar) in the installed app.
//
// Screens run edge to edge and their own header fills the top of the screen:
// the teal tab header on the main tabs, the trip photo on a trip, a white
// header on trip sections. The status bar takes that header's colour.
//
// iOS keeps the status-bar style an app was added to the Home Screen with,
// so two kinds of install exist and both are handled here:
//
// - Older installs ("black-translucent") draw the page under the clock. iOS 26
//   lays a soft gradient over the top ~100pt in the page's `theme-color` and
//   picks the clock's colour (dark or white) from it. So theme-color is always
//   the colour at the top of the screen: the gradient then disappears into
//   the header, and the clock is readable on it.
// - Newer installs ("default", see index.html) start the page below the
//   clock. iOS paints the bar solid in the colour of a fixed, full-width box
//   over the page's top edge: AppLayout's `.status-bar-probe`, which paints
//   nothing itself. The clock follows that colour too.
//
// Never paint a colour under the clock that differs from theme-color: in the
// older installs iOS mixes the two, which is how a teal band once appeared
// over white pages.

import { useEffect, useState } from "react";

/** The page background on most screens. */
export const STATUS_BAR_PAGE = "#f6f7f9";
/** Trip sections and onboarding, which start with a white header. */
export const STATUS_BAR_WHITE = "#ffffff";
/** The trip builder (/trips/new), whose page is Tailwind gray-50. */
export const STATUS_BAR_BUILDER = "#f9fafb";
/** The teal header at the top of the main tabs (its top edge colour). */
export const STATUS_BAR_TEAL = "#0f766e";
/** Behind the clock over a trip photo: the darkened top of the photo. */
export const STATUS_BAR_PHOTO = "#0b1014";

/**
 * How far below the clock a header must still reach to own the status bar,
 * in px. Covers the soft edge iOS draws just under the clock.
 */
export const STATUS_BAR_EDGE = 44;

/** Colour at the top of a screen when no header sits behind the clock. */
export function statusBarColorFor(pathname: string): string {
  if (pathname === "/trips/new" || pathname === "/app/trips/new") return STATUS_BAR_BUILDER;
  if (/^\/app\/trips\/[^/]+\/ai-plan\//.test(pathname)) return STATUS_BAR_PAGE;
  // Trip sections (white sticky header) and onboarding (white page).
  if (/^\/app\/trips\/[^/]+\/[^/]+/.test(pathname)) return STATUS_BAR_WHITE;
  return STATUS_BAR_PAGE;
}

/** True for colours that need the dark clock. */
export function isLightColor(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return true;
  const n = parseInt(m[1], 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Where black and white text have equal contrast.
  return L > 0.179;
}

// ── Header colour: set while a header sits behind the clock ──────────────

let headerColor: string | null = null;
const listeners = new Set<() => void>();

export function getStatusBarHeaderColor(): string | null {
  return headerColor;
}

export function subscribeStatusBarHeader(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setStatusBarHeaderColor(color: string | null): void {
  if (color === headerColor) return;
  headerColor = color;
  listeners.forEach((l) => l());
}

let safeTopProbe: HTMLDivElement | null = null;
/** env(safe-area-inset-top) in px: the clock's height where the page runs under it, else 0. */
export function safeAreaTop(): number {
  if (typeof document === "undefined") return 0;
  if (!safeTopProbe || !safeTopProbe.isConnected) {
    safeTopProbe = document.createElement("div");
    safeTopProbe.setAttribute("aria-hidden", "true");
    safeTopProbe.style.cssText =
      "position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none;";
    document.body.appendChild(safeTopProbe);
  }
  return safeTopProbe.getBoundingClientRect().height;
}

/**
 * While the element sits behind the clock (and the soft edge iOS draws just
 * below it), the status bar takes `color`. Use on the header at the very top
 * of a screen: `<div ref={useStatusBarHeader(STATUS_BAR_TEAL)}>`. Returns a
 * callback ref, so it also works for headers that render after data loads.
 *
 * `pinned`: the header turns into a bar pinned under the clock once it
 * scrolls away (TabHeroHeader), so the top of the screen keeps its colour
 * for as long as the header is on the page.
 */
export function useStatusBarHeader(color: string, pinned = false): (el: HTMLElement | null) => void {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!el) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const edge = safeAreaTop() + STATUS_BAR_EDGE;
      const owns = r.width > 0 && (pinned || (r.top < edge && r.bottom >= edge));
      setStatusBarHeaderColor(owns ? color : null);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    resize?.observe(el);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      resize?.disconnect();
      setStatusBarHeaderColor(null);
    };
  }, [el, color, pinned]);
  return setEl;
}

// ── Applying it ──────────────────────────────────────────────────────────

/**
 * A dark theme-color is only set once the app has been open ~1s. If iOS read
 * theme-color only once at launch, a dark launch colour would stay for the
 * whole session; this way the launch colour is always the light page colour.
 */
const DARK_AFTER_MS = 900;
let pendingTheme = 0;

/** Point `<meta name="theme-color">` at `color`. */
export function setThemeColor(color: string): void {
  if (typeof document === "undefined") return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) return;
  window.clearTimeout(pendingTheme);
  const wait = isLightColor(color) ? 0 : DARK_AFTER_MS - performance.now();
  if (wait > 0) {
    pendingTheme = window.setTimeout(() => meta.setAttribute("content", color), wait);
  } else {
    meta.setAttribute("content", color);
  }
}

/** The page background (shown past the ends of a page). Returns a restore function. */
export function applyPageBackground(color: string): () => void {
  const body = document.body;
  const html = document.documentElement;
  const prevBody = body.style.backgroundColor;
  const prevHtml = html.style.backgroundColor;
  body.style.backgroundColor = color;
  html.style.backgroundColor = color;
  return () => {
    body.style.backgroundColor = prevBody;
    html.style.backgroundColor = prevHtml;
  };
}

/** Theme-color as index.html sets it, to restore when the app shell unmounts. */
export function initialThemeColor(): string {
  return document.querySelector('meta[name="theme-color"]')?.getAttribute("content") || STATUS_BAR_PAGE;
}
