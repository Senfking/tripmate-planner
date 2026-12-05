// The colour of the strip behind the iPhone clock and battery.
//
// index.html uses the normal ("default") status bar style: iOS draws an
// opaque bar and lays the page out below it. iOS 26 takes the bar's colour
// from the page (a pinned header at the top, else the body background), and
// older versions read <meta name="theme-color">. We set both to match the top
// of the current screen so the bar looks like part of the page.
//
// We used to draw under the bar ("black-translucent"). On iOS 26 that adds a
// system blur over the top of the page that CSS cannot remove, which showed
// as a teal fade on trip pages.

/** Teal hero headers (tab pages) and the trip cover photo. Readable with light or dark clock text. */
export const STATUS_BAR_TEAL = "#0f766e";
/** Screens whose top is a white card header. */
export const STATUS_BAR_WHITE = "#ffffff";
/** Screens that start on the page background. */
export const STATUS_BAR_PAGE = "#f6f7f9";

export function statusBarColorFor(pathname: string): string {
  if (pathname === "/app/more") return STATUS_BAR_PAGE;
  // Trip home and the AI plan view start on a photo: teal.
  if (/^\/app\/trips\/[^/]+\/ai-plan\//.test(pathname)) return STATUS_BAR_TEAL;
  // Trip sections (white header) and onboarding (white page).
  if (/^\/app\/trips\/[^/]+\/[^/]+/.test(pathname)) return STATUS_BAR_WHITE;
  return STATUS_BAR_TEAL;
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
