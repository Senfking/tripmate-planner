// The colour behind the iPhone clock.
//
// index.html uses the normal ("default") status bar style, so iOS lays the
// page out below the clock. iOS 26 then either blurs the top of the page or,
// if a pinned, opaque, full-width box sits at the top edge, fills the bar with
// that box's colour. AppLayout's StatusBarShield is that box: its colour comes
// from statusBarColorFor(), and turns teal while a teal hero marked
// `data-status-bar-hero` is under it. `theme-color` is set too, for older iOS
// and Android, but iOS 26 ignores it.
//
// Don't go back to "black-translucent": iOS keeps the blur over the page there
// as well, and home-screen installs keep whichever style they were added with.

/** Teal hero headers, while they are under the clock. */
export const STATUS_BAR_TEAL = "#0f766e";
/** Trip sections, which start with a white sticky header. */
export const STATUS_BAR_WHITE = "#ffffff";
/** Everything else: the page background. */
export const STATUS_BAR_PAGE = "#f6f7f9";

/** Colour for the top of a screen once any teal hero has scrolled away. */
export function statusBarColorFor(pathname: string): string {
  if (/^\/app\/trips\/[^/]+\/ai-plan\//.test(pathname)) return STATUS_BAR_PAGE;
  // Trip sections (white sticky header) and onboarding (white page).
  if (/^\/app\/trips\/[^/]+\/[^/]+/.test(pathname)) return STATUS_BAR_WHITE;
  return STATUS_BAR_PAGE;
}

/** Point the status bar at `color`. Returns a function that restores the previous state. */
export function applyStatusBarColor(color: string): () => void {
  const body = document.body;
  const prevBody = body.style.backgroundColor;
  body.style.backgroundColor = color;

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const prevMeta = meta?.getAttribute("content") ?? null;
  meta?.setAttribute("content", color);

  return () => {
    body.style.backgroundColor = prevBody;
    if (meta && prevMeta !== null) meta.setAttribute("content", prevMeta);
  };
}
