// Scrolling the app's pages.
//
// On phones AppLayout keeps the document still and scrolls its own box,
// `#app-scroll`, which starts below a solid strip under the iPhone clock. That
// way nothing ever moves under the clock, so iOS 26 has nothing to blur there.
// On desktop, and on pages outside AppLayout, the window scrolls as usual.
//
// Use these helpers instead of `window.scrollY` / `window.scrollTo` for
// anything inside the app.

export const APP_SCROLL_ID = "app-scroll";

/** The box that scrolls the page on phones, or null when the window scrolls. */
export function appScroller(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const el = document.getElementById(APP_SCROLL_ID);
  if (!el) return null;
  const overflowY = getComputedStyle(el).overflowY;
  return overflowY === "auto" || overflowY === "scroll" ? el : null;
}

/** How far the page is scrolled. */
export function appScrollTop(): number {
  const el = appScroller();
  return el ? el.scrollTop : window.scrollY;
}

/** Scroll the page. */
export function appScrollTo(options: ScrollToOptions): void {
  const el = appScroller();
  if (el) el.scrollTo(options);
  else window.scrollTo(options);
}

/** Top of the visible page area, in viewport coordinates. */
export function appViewportTop(): number {
  const el = appScroller();
  return el ? el.getBoundingClientRect().top : 0;
}

/** Scroll so `target` sits `gap` px below the top of the visible page area. */
export function appScrollToElement(target: Element, gap = 24, behavior: ScrollBehavior = "smooth"): void {
  const top = appScrollTop() + target.getBoundingClientRect().top - appViewportTop() - gap;
  appScrollTo({ top: Math.max(0, top), behavior });
}

/** Listen for page scrolls, whichever box scrolls. Returns an unsubscribe function. */
export function onAppScroll(listener: () => void): () => void {
  const el = typeof document !== "undefined" ? document.getElementById(APP_SCROLL_ID) : null;
  window.addEventListener("scroll", listener, { passive: true });
  el?.addEventListener("scroll", listener, { passive: true });
  return () => {
    window.removeEventListener("scroll", listener);
    el?.removeEventListener("scroll", listener);
  };
}
