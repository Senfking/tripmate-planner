// The colour at the top of the screen, behind and below the iPhone clock.
//
// index.html uses the normal ("default") status bar style: iOS lays the page
// out below the clock and draws the clock in black. iOS 26 blurs and tints
// anything that scrolls up under the clock, which showed as a pale band over
// the teal headers. So on phones nothing scrolls under it any more:
// AppLayout keeps the document still, puts a solid strip in this colour at
// the top, and scrolls its own box below the strip (see src/lib/appScroll.ts).
// The colour is the screen's own light background, so the top reads like a
// native app: a light bar, black clock, the page below.
//
// Don't go back to "black-translucent": iOS keeps the blur there as well, and
// home-screen installs keep whichever style they were added with.

/** Under the clock in old installs that use "black-translucent" (white clock text). */
export const STATUS_BAR_TEAL = "#0f766e";
/** Trip sections, which start with a white sticky header. */
export const STATUS_BAR_WHITE = "#ffffff";
/** Everything else: the page background. */
export const STATUS_BAR_PAGE = "#f6f7f9";
/** The trip builder (/trips/new), whose page is Tailwind gray-50. */
export const STATUS_BAR_BUILDER = "#f9fafb";

/** Colour for the strip at the top of a screen. */
export function statusBarColorFor(pathname: string): string {
  if (pathname === "/trips/new" || pathname === "/app/trips/new") return STATUS_BAR_BUILDER;
  if (/^\/app\/trips\/[^/]+\/ai-plan\//.test(pathname)) return STATUS_BAR_PAGE;
  // Trip sections (white sticky header) and onboarding (white page).
  if (/^\/app\/trips\/[^/]+\/[^/]+/.test(pathname)) return STATUS_BAR_WHITE;
  return STATUS_BAR_PAGE;
}

/** Point the status bar at `color`. Returns a function that restores the previous state. */
export function applyStatusBarColor(color: string): () => void {
  // The page background shows behind the clock, so it matches the strip.
  const body = document.body;
  const html = document.documentElement;
  const prevBody = body.style.backgroundColor;
  const prevHtml = html.style.backgroundColor;
  body.style.backgroundColor = color;
  html.style.backgroundColor = color;

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const prevMeta = meta?.getAttribute("content") ?? null;
  meta?.setAttribute("content", color);

  return () => {
    body.style.backgroundColor = prevBody;
    html.style.backgroundColor = prevHtml;
    if (meta && prevMeta !== null) meta.setAttribute("content", prevMeta);
  };
}
