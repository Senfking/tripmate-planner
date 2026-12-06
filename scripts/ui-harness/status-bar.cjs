#!/usr/bin/env node
/*
 * Will iOS 26 blur the top of the home-screen app?
 *
 * iOS hit-tests the top centre of the page, 4px down, walks up to the first
 * fixed or sticky element, and paints the status bar in its colour if that
 * element is opaque, at least ~90% of the width and taller than 10px.
 * Otherwise it blurs the top ~105pt. This applies the same rule in Chromium,
 * on each main screen, at the top and after scrolling.
 * (A third-party reading of WebKit: github.com/rexdotsh/ios-pwa-top-blur.)
 *
 *   node scripts/ui-harness/status-bar.cjs [outDir]
 * Env: DEVICE="iPhone 16"
 */
const fs = require("fs");
const path = require("path");
const { openApp, TRIP } = require("./harness.cjs");

const outDir = process.argv[2] || "ui-shots";
fs.mkdirSync(outDir, { recursive: true });
const device = process.env.DEVICE || "iPhone 16";

const SCREENS = [
  ["trips", "/app/trips"],
  ["trip-home", `/app/trips/${TRIP}`],
  ["expenses", `/app/trips/${TRIP}/expenses`],
  ["bookings", `/app/trips/${TRIP}/bookings`],
  ["more", "/app/more"],
];

function edgeCandidate() {
  const vw = window.innerWidth;
  // iOS's hit test ignores pointer-events; elementFromPoint doesn't.
  const st = document.createElement("style");
  st.textContent = "* { pointer-events: auto !important; }";
  document.head.appendChild(st);
  const hit = document.elementFromPoint(vw / 2, 4);
  st.remove();
  let el = hit;
  while (el && el !== document.documentElement) {
    const cs = getComputedStyle(el);
    if (cs.position === "fixed" || cs.position === "sticky") {
      const r = el.getBoundingClientRect();
      const bg = cs.backgroundColor;
      const alpha = bg.startsWith("rgba") ? Number(bg.split(",")[3]) : bg === "transparent" ? 0 : 1;
      const ok = r.top <= 4 && r.width >= 0.9 * (vw - 8) && r.height > 10 && Number(cs.opacity) >= 0.1
        && cs.visibility !== "hidden" && alpha >= 0.75 && (cs.backdropFilter || "none") === "none";
      return { ok, bg, w: Math.round(r.width), h: Math.round(r.height), tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 60) };
    }
    el = el.parentElement;
  }
  return { ok: false, hit: hit ? `${hit.tagName.toLowerCase()}.${String(hit.className).slice(0, 50)}` : null };
}

let failed = 0;
(async () => {
  for (const [name, p] of SCREENS) {
    const { browser, page, errors } = await openApp({ path: p, device, scale: 2 });
    await page.waitForTimeout(1200);
    for (const at of ["top", "scrolled"]) {
      if (at === "scrolled") { await page.mouse.wheel(0, 600); await page.waitForTimeout(500); }
      const r = await page.evaluate(edgeCandidate);
      console.log(`${r.ok ? "PASS" : "FAIL"}  ${name} (${at}): ${r.ok ? `solid ${r.bg} from <${r.tag}> ${r.w}x${r.h}` : `blur (${JSON.stringify(r)})`}`);
      if (!r.ok) failed++;
      await page.screenshot({ path: path.join(outDir, `status-${name}-${at}.png`), clip: { x: 0, y: 0, width: page.viewportSize().width, height: 220 } });
    }
    if (errors.length) console.log("  page errors: " + errors.slice(0, 2).join(" | "));
    await browser.close();
  }
  console.log(failed ? `\n${failed} screen(s) would blur` : "\nNo screen would blur");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
