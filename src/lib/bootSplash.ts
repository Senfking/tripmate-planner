// The opening animation (#boot-splash in index.html).
//
// It sits over everything from the first paint and only becomes visible if
// the app takes more than ~350ms to start (a CSS delay). It stays while any
// AppLoader is on screen (auth check, loading a screen's code), so the user
// sees one continuous animation instead of a spinner after it, and fades out
// once the first real screen has rendered.

const SPLASH_ID = "boot-splash";

let loaders = 0;
let booted = false;
let pendingHide = 0;

function splash(): HTMLElement | null {
  return typeof document === "undefined" ? null : document.getElementById(SPLASH_ID);
}

/** True while the opening animation is still on the page. */
export function bootSplashPresent(): boolean {
  return splash() !== null;
}

function hideWhenIdle(): void {
  if (pendingHide) cancelAnimationFrame(pendingHide);
  // Wait a frame: a loader that unmounts is often replaced by the next one
  // in the same commit, and the count only looks like zero in between.
  pendingHide = requestAnimationFrame(() => {
    pendingHide = 0;
    if (loaders > 0) return;
    const el = splash();
    if (!el) return;
    const visible = parseFloat(getComputedStyle(el).opacity) > 0.01;
    if (!visible) {
      el.remove();
      return;
    }
    // Freeze it fully shown, then fade it out.
    el.classList.add("is-shown");
    requestAnimationFrame(() => {
      el.classList.remove("is-shown");
      el.classList.add("is-leaving");
      window.setTimeout(() => el.remove(), 360);
    });
  });
}

/** main.tsx: React has rendered its first frame. */
export function markBootRendered(): void {
  booted = true;
  hideWhenIdle();
}

/** AppLoader mounted: keep the opening animation up. */
export function loaderMounted(): void {
  loaders += 1;
}

/** AppLoader unmounted. */
export function loaderUnmounted(): void {
  loaders = Math.max(0, loaders - 1);
  if (booted && loaders === 0) hideWhenIdle();
}
