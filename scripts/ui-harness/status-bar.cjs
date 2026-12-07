#!/usr/bin/env node
/*
 * Does anything ever scroll under the iPhone clock?
 *
 * iOS 26 blurs and tints whatever scrolls up under the status bar of a
 * home-screen app. On phones AppLayout keeps the document still and scrolls
 * its own box (#app-scroll) below a solid strip, so there is never anything
 * under the clock to blur. This checks, on each main screen at each phone
 * size, at the top and after scrolling:
 *   - the document never scrolls (window.scrollY stays 0, even when asked to)
 *   - the page box does scroll (when there is enough content)
 *   - the top strip's pixels are one solid colour, and the same after scrolling
 *   - the strip matches the html background (what iOS shows behind the clock)
 *   - no page-sized wrapper keeps a transform (that would trap fixed overlays)
 *
 *   node scripts/ui-harness/status-bar.cjs [outDir]
 * Env: DEVICES="iPhone 16,iPhone SE (3rd gen)"  (default: every PHONE_SIZES entry)
 */
const fs = require("fs");
const path = require("path");
const { openApp, TRIP, PHONE_SIZES } = require("./harness.cjs");

const outDir = process.argv[2] || "ui-shots";
fs.mkdirSync(outDir, { recursive: true });
const devices = process.env.DEVICES ? process.env.DEVICES.split(",") : PHONE_SIZES;

const SCREENS = [
  ["trips", "/app/trips"],
  ["trip-home", `/app/trips/${TRIP}`],
  ["trip-expenses", `/app/trips/${TRIP}/expenses`],
  ["trip-bookings", `/app/trips/${TRIP}/bookings`],
  ["trip-itinerary", `/app/trips/${TRIP}/itinerary`],
  ["expenses", "/app/expenses"],
  ["decisions", "/app/decisions"],
  ["ideas", "/app/ideas"],
  ["itinerary", "/app/itinerary"],
  ["more", "/app/more"],
  ["new-trip", "/trips/new"],
];

function state() {
  const strip = document.querySelector(".app-shell-top");
  const scroller = document.getElementById("app-scroll");
  const r = strip?.getBoundingClientRect();
  // Page-sized boxes that keep a transform become the containing block of
  // position: fixed overlays inside them.
  const trapped = [];
  for (const el of scroller ? scroller.querySelectorAll("*") : []) {
    const cs = getComputedStyle(el);
    if (cs.transform !== "none" && el.getBoundingClientRect().height > window.innerHeight * 0.6) {
      trapped.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`);
    }
  }
  return {
    shell: document.documentElement.classList.contains("app-shell"),
    stripH: r ? Math.round(r.height) : 0,
    stripTop: r ? Math.round(r.top) : null,
    stripBg: strip ? getComputedStyle(strip).backgroundColor : null,
    htmlBg: getComputedStyle(document.documentElement).backgroundColor,
    scrollerOverflow: scroller ? getComputedStyle(scroller).overflowY : null,
    scrollerTop: scroller ? Math.round(scroller.getBoundingClientRect().top) : null,
    canScroll: scroller ? scroller.scrollHeight > scroller.clientHeight + 4 : false,
    scrollTop: scroller ? Math.round(scroller.scrollTop) : 0,
    winY: window.scrollY,
    docOverflow: document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight,
    trapped: trapped.slice(0, 3),
  };
}

// Distinct colours in rows [y0, y1) of a PNG screenshot.
async function bandColours(page, y0, y1) {
  const buf = await page.screenshot({ clip: { x: 0, y: y0, width: page.viewportSize().width, height: y1 - y0 } });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return [...seen];
  }, buf.toString("base64"));
}

const rgb = (s) => (s || "").replace(/^rgba?\(|\)$/g, "").split(",").slice(0, 3).map((x) => x.trim()).join(",");

let failed = 0;
const fail = (msg) => { failed++; console.log("  FAIL " + msg); };

(async () => {
  for (const device of devices) {
    console.log(`\n== ${device}`);
    for (const [name, p] of SCREENS) {
      const { browser, page, errors } = await openApp({ path: p, device, scale: 1 });
      await page.waitForTimeout(1500);
      const s0 = await page.evaluate(state);
      const problems = [];
      if (!s0.shell) problems.push("app shell not active");
      if (s0.stripTop !== 0 || s0.stripH < 16) problems.push(`strip ${s0.stripH}px at ${s0.stripTop}`);
      if (s0.scrollerOverflow !== "auto") problems.push(`page box overflow ${s0.scrollerOverflow}`);
      if (s0.scrollerTop !== s0.stripH) problems.push(`page box starts at ${s0.scrollerTop}, strip ends at ${s0.stripH}`);
      if (rgb(s0.htmlBg) !== rgb(s0.stripBg)) problems.push(`html ${s0.htmlBg} != strip ${s0.stripBg}`);
      if (s0.trapped.length) problems.push(`transform left on ${s0.trapped.join(", ")}`);
      const top0 = await bandColours(page, 0, s0.stripH || 16);
      if (top0.length !== 1 || top0[0] !== rgb(s0.stripBg)) problems.push(`top band at rest: ${top0.slice(0, 4).join(" | ")}`);
      await page.screenshot({ path: path.join(outDir, `top-${device.replace(/\W+/g, "")}-${name}-rest.png`), clip: { x: 0, y: 0, width: page.viewportSize().width, height: 260 } });

      // Scroll the way a finger would (wheel over the page), then ask the window too.
      const vp = page.viewportSize();
      await page.mouse.move(vp.width / 2, vp.height / 2);
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(400);
      await page.evaluate(() => window.scrollTo(0, 400));
      await page.waitForTimeout(200);
      const s1 = await page.evaluate(state);
      if (s1.winY !== 0) problems.push(`document scrolled to ${s1.winY}`);
      if (s1.docOverflow > 0) problems.push(`document taller than the screen by ${s1.docOverflow}px`);
      if (s0.canScroll && s1.scrollTop === 0) problems.push("page box did not scroll");
      const top1 = await bandColours(page, 0, s0.stripH || 16);
      if (top1.length !== 1 || top1[0] !== top0[0]) problems.push(`top band after scroll: ${top1.slice(0, 4).join(" | ")}`);
      await page.screenshot({ path: path.join(outDir, `top-${device.replace(/\W+/g, "")}-${name}-scrolled.png`), clip: { x: 0, y: 0, width: vp.width, height: 260 } });

      if (problems.length) { console.log(`FAIL ${name}`); problems.forEach(fail); }
      else console.log(`PASS ${name}: strip ${s0.stripH}px rgb(${top0[0]}), scrolled ${s1.scrollTop}px, document still`);
      if (errors.length) console.log("  page errors: " + errors.slice(0, 2).join(" | "));
      await browser.close();
    }
  }
  console.log(failed ? `\n${failed} problem(s)` : "\nNothing ever scrolls under the clock");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
