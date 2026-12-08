// Scrolling the app's pages.
//
// Pages scroll the window, on phones and desktop alike (screens run edge to
// edge, under the iPhone clock; see src/lib/statusBar.ts). These helpers are
// the one place that knows that, so use them instead of window.scrollY /
// window.scrollTo inside the app.

/** How far the page is scrolled. Negative while iOS bounces past the top. */
export function appScrollTop(): number {
  return window.scrollY;
}

/** Scroll the page. */
export function appScrollTo(options: ScrollToOptions): void {
  window.scrollTo(options);
}

/** Scroll so `target` sits `gap` px below the top of the screen. */
export function appScrollToElement(target: Element, gap = 24, behavior: ScrollBehavior = "smooth"): void {
  const top = window.scrollY + target.getBoundingClientRect().top - gap;
  window.scrollTo({ top: Math.max(0, top), behavior });
}

/** Listen for page scrolls. Returns an unsubscribe function. */
export function onAppScroll(listener: () => void): () => void {
  window.addEventListener("scroll", listener, { passive: true });
  return () => window.removeEventListener("scroll", listener);
}
