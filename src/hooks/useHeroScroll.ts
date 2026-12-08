import { useEffect, useState } from "react";
import { safeAreaTop, STATUS_BAR_EDGE } from "@/lib/statusBar";

/**
 * True once `el`'s bottom edge has scrolled above the line `px` below the
 * iPhone clock: time to show the slim bar a big header turns into. Pass the
 * slim bar's height, so the bar appears while the header still fills the
 * space it takes and nothing behind the clock changes colour.
 */
export function useScrolledPast(el: HTMLElement | null, px: number): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!el) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      setPast(r.width > 0 && r.bottom < safeAreaTop() + px);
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
    };
  }, [el, px]);
  return past;
}

/**
 * Scroll effects for a full-width photo header at the top of a screen.
 *
 * - Pulling down past the top (iOS bounce) stretches the photo from its
 *   bottom edge, so the gap above it fills with photo, never a blank band.
 * - Scrolling up moves the photo at 60% of the page's speed (parallax).
 * - Returns `compact`: true once the header has scrolled up under the clock,
 *   for a small pinned title bar. Same edge the status bar switches at.
 *
 * `media` is the photo layer inside `hero`; give it `transform-origin:
 * bottom` and let `hero` clip only sideways (overflow-x: clip).
 */
export function useHeroScroll(hero: HTMLElement | null, media: HTMLElement | null): boolean {
  const compact = useScrolledPast(hero, STATUS_BAR_EDGE);

  useEffect(() => {
    if (!hero || !media) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const h = hero.offsetHeight || 1;
      if (y < 0) media.style.transform = `scale(${1 + -y / h})`;
      else if (!reduceMotion && y < h) media.style.transform = `translate3d(0, ${Math.round(y * 0.4)}px, 0)`;
      else media.style.transform = "";
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      media.style.transform = "";
    };
  }, [hero, media]);

  return compact;
}
