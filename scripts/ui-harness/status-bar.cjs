#!/usr/bin/env node
/*
 * The top of the phone screen in the installed app, as the iPhone shows it.
 *
 * iOS keeps the status-bar style an app was added to the Home Screen with,
 * so two kinds of install exist (see src/lib/statusBar.ts):
 *   under  Older installs ("black-translucent"). The page runs to the top of
 *          the screen, behind the clock. iOS lays a soft gradient in the
 *          page's theme-color over the top ~100pt (about 60% at the very top,
 *          40% at the bottom of the clock, gone ~38pt lower; measured from
 *          real screenshots) and picks the clock colour from theme-color.
 *   below  Newer installs ("default"). The page starts below the clock. iOS
 *          paints the bar solid in the colour of the fixed, full-width box it
 *          finds 4px below the page's top edge (WebKit's rule, pointer-events
 *          ignored), with the clock in contrast.
 *
 * For each phone, install kind and screen it renders what the phone shows
 * (clock drawn in), at the top, part way down and further down, and checks:
 *   - under: theme-color matches what is at the top of the page, so the
 *     gradient disappears into it (same colour, or both dark for a photo)
 *   - below: the bar colour iOS would pick matches the top of the page
 *   - the clock has contrast on what is behind it
 *
 *   node scripts/ui-harness/status-bar.cjs [outDir]
 * Env: DEVICES="iPhone 17 Pro,iPhone SE"  KINDS="under,below"
 *      SCREENS="trips,trip-home"  SCALE=2
 *      HARNESS_PHOTO=path/to/photo.jpg  (shown for every photo; a bright sky
 *      at the top is the hard case for the white clock)
 */
const fs = require("fs");
const path = require("path");
const { devices } = require("playwright");
const { openApp, TRIP } = require("./harness.cjs");

const outDir = process.argv[2] || "ui-shots";
fs.mkdirSync(outDir, { recursive: true });

// Screen size and safe-area insets in points.
const PHONES = {
  "iPhone 17 Pro": { width: 402, height: 874, top: 62, bottom: 34 },
  "iPhone 17 Pro Max": { width: 440, height: 956, top: 62, bottom: 34 },
  "iPhone 14": { width: 390, height: 844, top: 47, bottom: 34 },
  "iPhone SE": { width: 375, height: 667, top: 20, bottom: 0 },
};
const phones = process.env.DEVICES ? process.env.DEVICES.split(",") : Object.keys(PHONES);
const kinds = process.env.KINDS ? process.env.KINDS.split(",") : ["under", "below"];
const SCALE = Number(process.env.SCALE || 2);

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
const only = process.env.SCREENS ? process.env.SCREENS.split(",") : null;

function descriptor(phone, kind) {
  const p = PHONES[phone];
  const height = kind === "under" ? p.height : p.height - p.top;
  return {
    userAgent: devices["iPhone 14"].userAgent,
    viewport: { width: p.width, height },
    screen: { width: p.width, height: p.height },
    deviceScaleFactor: SCALE,
    isMobile: true,
    hasTouch: true,
  };
}

// Runs in the page: theme-color, and the bar colour WebKit would pick.
function statusInfo() {
  const themeColor = document.querySelector('meta[name="theme-color"]')?.getAttribute("content") || null;
  const vw = window.innerWidth;
  const describe = (el) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${String(el.className || "").split(" ").slice(0, 3).join(".")}`;
  const unblock = document.createElement("style");
  unblock.textContent = "*{pointer-events:auto !important}";
  document.head.appendChild(unblock);
  const stack = document.elementsFromPoint(vw / 2, 4);
  unblock.remove();
  let bar = { kind: "blur", by: null, color: null };
  for (const hit of stack) {
    let el = hit;
    while (el && el !== document.documentElement && el !== document.body) {
      const pos = getComputedStyle(el).position;
      if (pos === "fixed" || pos === "sticky") break;
      el = el.parentElement;
    }
    if (!el || el === document.documentElement || el === document.body) {
      bar = { kind: "blur", by: `normal-flow ${describe(hit)}`, color: null };
      break;
    }
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.1) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 0.9 * (vw - 8)) {
      bar = { kind: "blur", by: `narrow ${describe(el)}`, color: null };
      break;
    }
    const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
    const [rr, gg, bb, aa = 1] = m ? m[1].split(",").map(Number) : [0, 0, 0, 0];
    if (cs.backdropFilter && cs.backdropFilter !== "none") {
      bar = { kind: "solid", by: `${describe(el)} (backdrop-filter: page colour)`, color: getComputedStyle(document.documentElement).backgroundColor };
    } else if (aa >= 0.75) {
      bar = { kind: "solid", by: describe(el), color: `rgb(${rr}, ${gg}, ${bb})` };
    } else {
      bar = { kind: "solid", by: `${describe(el)} (translucent)`, color: getComputedStyle(document.documentElement).backgroundColor };
    }
    break;
  }
  return { themeColor, bar, scrollY: Math.round(window.scrollY), docH: document.documentElement.scrollHeight, vh: window.innerHeight };
}

// Runs in a blank page: draws what the phone shows.
async function compose({ png, kind, top, width, scale, themeColor, barColor, barKind }) {
  const img = new Image();
  img.src = "data:image/png;base64," + png;
  await img.decode();
  const T = top * scale;
  const W = img.width;
  const H = kind === "under" ? img.height : img.height + T;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const parse = (col) => {
    if (!col) return [246, 247, 249];
    if (col.startsWith("#")) {
      const n = parseInt(col.slice(1, 7), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    return col.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
  };
  const lum = ([r, g, b]) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  let clockOn;
  if (kind === "under") {
    ctx.drawImage(img, 0, 0);
    // iOS's gradient: tint share by row, in units of the clock's height.
    const pts = [[0, 0.6], [0.72, 0.57], [0.89, 0.48], [1, 0.4], [1.13, 0.33], [1.26, 0.18], [1.45, 0.05], [1.62, 0]];
    const tAt = (y) => {
      const u = y / T;
      for (let i = 1; i < pts.length; i++) {
        if (u <= pts[i][0]) {
          const [u0, t0] = pts[i - 1];
          const [u1, t1] = pts[i];
          return t0 + ((t1 - t0) * (u - u0)) / (u1 - u0);
        }
      }
      return 0;
    };
    const band = Math.ceil(1.62 * T);
    // Blur under the gradient, strongest at the top.
    const blurred = document.createElement("canvas");
    blurred.width = W;
    blurred.height = band;
    const bctx = blurred.getContext("2d");
    bctx.filter = `blur(${8 * scale}px)`;
    bctx.drawImage(img, 0, 0, W, band, 0, 0, W, band);
    const tint = parse(themeColor);
    const base = ctx.getImageData(0, 0, W, band);
    const blur = bctx.getImageData(0, 0, W, band);
    for (let y = 0; y < band; y++) {
      const t = tAt(y);
      const b = Math.min(1, t / 0.4);
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        for (let k = 0; k < 3; k++) {
          const v = base.data[i + k] * (1 - b) + blur.data[i + k] * b;
          base.data[i + k] = v * (1 - t) + tint[k] * t;
        }
      }
    }
    ctx.putImageData(base, 0, 0);
    clockOn = parse(themeColor);
  } else {
    ctx.drawImage(img, 0, T);
    if (barKind === "solid") {
      ctx.fillStyle = barColor;
      ctx.fillRect(0, 0, W, T);
    } else {
      // No box found: iOS blurs the page top into the bar.
      ctx.filter = `blur(${10 * scale}px)`;
      ctx.drawImage(img, 0, 0, W, T, 0, 0, W, T);
      ctx.filter = "none";
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(0, 0, W, T);
    }
    clockOn = barKind === "solid" ? parse(barColor) : [235, 235, 235];
  }
  // What is behind the clock, as drawn.
  const sample = ctx.getImageData(Math.round(W * 0.08), Math.round(T * 0.3), Math.round(W * 0.2), Math.max(1, Math.round(T * 0.4))).data;
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < sample.length; i += 4) { sr += sample[i]; sg += sample[i + 1]; sb += sample[i + 2]; n++; }
  const behind = [sr / n, sg / n, sb / n];
  const white = lum(clockOn) <= 0.179;
  const ink = white ? "#ffffff" : "#0b0b0c";
  const Lb = lum(behind);
  const Li = white ? 1 : lum([11, 11, 12]);
  const contrast = (Math.max(Lb, Li) + 0.05) / (Math.min(Lb, Li) + 0.05);
  // Clock, island, signal, battery.
  ctx.fillStyle = ink;
  const small = top < 30;
  const fs = (small ? 12 : 17) * scale;
  ctx.font = `600 ${fs}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
  ctx.textBaseline = "middle";
  const cy = (small ? top / 2 : top * 0.53) * scale;
  ctx.textAlign = small ? "center" : "left";
  ctx.fillText("9:41", small ? W / 2 : W * 0.085, cy);
  if (!small) {
    ctx.fillStyle = "#000";
    const iw = 126 * scale, ih = 37 * scale, ix = (W - iw) / 2, iy = 11 * scale;
    ctx.beginPath();
    ctx.roundRect(ix, iy, iw, ih, ih / 2);
    ctx.fill();
  }
  ctx.fillStyle = ink;
  const bx = W - (small ? 34 : 44) * scale, by = cy - 6 * scale;
  ctx.beginPath();
  ctx.roundRect(bx, by, 25 * scale, 12 * scale, 3.5 * scale);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    const h = (4 + i * 2.6) * scale;
    ctx.fillRect(bx - (48 - i * 6) * scale, cy + 6 * scale - h, 4 * scale, h);
  }
  return { png: c.toDataURL("image/png").split(",")[1], contrast: Math.round(contrast * 10) / 10, behind: behind.map(Math.round), ink };
}

const dist = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));
const rgb = (col) => {
  if (!col) return null;
  if (col.startsWith("#")) {
    const n = parseInt(col.slice(1, 7), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return col.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
};
const lumOf = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

// Colour of a few rows of the page, as rendered (the probe paints nothing).
// `median`: the row's typical colour, so a bar's title or icons crossing the
// row don't count, only what fills it.
async function pageRows(page, y, scale, median = false) {
  const w = page.viewportSize().width;
  const buf = await page.screenshot({ clip: { x: 0, y, width: w, height: 3 } });
  return page.evaluate(async ({ b64, median }) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    if (median) {
      const ch = [[], [], []];
      for (let i = 0; i < d.length; i += 4) { ch[0].push(d[i]); ch[1].push(d[i + 1]); ch[2].push(d[i + 2]); }
      return ch.map((a) => a.sort((x, y) => x - y)[a.length >> 1]);
    }
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    return [r / n, g / n, b / n].map(Math.round);
  }, { b64: buf.toString("base64"), scale, median });
}

// Clearly on opposite sides: a pale colour against a deep one (teal, a
// photo's shade). Mid tones, like a header's lighter middle, count as either.
const opposite = (a, b) => {
  const [la, lb] = [lumOf(a), lumOf(b)];
  return (la > 0.45 && lb < 0.25) || (lb > 0.45 && la < 0.25);
};

(async () => {
  let failures = 0;
  const results = [];
  for (const phone of phones) {
    const p = PHONES[phone];
    if (!p) throw new Error(`Unknown phone ${phone}`);
    for (const kind of kinds) {
      for (const [name, route] of SCREENS) {
        if (only && !only.includes(name)) continue;
        const { browser, page, errors } = await openApp({
          path: route,
          device: descriptor(phone, kind),
          scale: SCALE,
          safeArea: { top: kind === "under" ? p.top : 0, bottom: p.bottom },
          standalone: true,
        });
        const blank = await browser.newPage();
        // At the top, part way (a header half under the clock) and further down.
        for (const [state, y] of [["top", 0], ["mid", 190], ["scrolled", 480]]) {
          if (y) {
            await page.evaluate((to) => window.scrollTo(0, to), y);
            await page.waitForTimeout(700);
          } else {
            await page.waitForTimeout(400);
          }
          const info = await page.evaluate(statusInfo);
          const top = await pageRows(page, 0, SCALE);
          const below = await pageRows(page, 28, SCALE);
          // Where iOS lays its gradient (under the clock and ~60% of its
          // height below it): what fills those rows of the page.
          const band = [];
          if (kind === "under") {
            for (const f of [0.1, 0.5, 0.95, 1.25, 1.5]) band.push(await pageRows(page, Math.round(p.top * f), SCALE, true));
          }
          const shot = await page.screenshot();
          const out = await blank.evaluate(compose, {
            png: shot.toString("base64"), kind, top: p.top, width: p.width, scale: SCALE,
            themeColor: info.themeColor, barColor: info.bar.color, barKind: info.bar.kind,
          });
          const file = path.join(outDir, `${phone.replace(/\s+/g, "-")}-${kind}-${name}-${state}.png`);
          fs.writeFileSync(file, Buffer.from(out.png, "base64"));
          // A header under the clock must be the status bar's colour (else
          // iOS mixes the two into a band). Page content scrolling under it
          // only has to be on the same side, light or dark: iOS's soft edge
          // then fades it out like any iPhone app.
          const problems = [];
          if (kind === "under") {
            const theme = rgb(info.themeColor);
            // iOS's gradient is invisible only over its own colour. Anything
            // else there shows as a band (a photo excepted: there it is the
            // shade that keeps the clock readable).
            // Only at the top of a screen: nothing is pinned under the clock,
            // so scrolled content passes under iOS's own soft status bar.
            if (state === "top" && info.themeColor !== "#0b1014") {
              const off = band.filter((c) => dist(theme, c) > 22);
              if (off.length) problems.push(`band: theme-color ${info.themeColor} over ${off.map((c) => `rgb(${c})`).join(", ")}`);
            }
          } else {
            if (info.bar.kind !== "solid") problems.push(`no solid bar (${info.bar.by})`);
            else {
              const bar = rgb(info.bar.color);
              if (dist(bar, top) > 24) problems.push(`bar ${info.bar.color} vs page top rgb(${top})`);
              if (state === "top" && info.bar.color !== "rgb(11, 16, 20)" && dist(bar, below) > 48) problems.push(`bar ${info.bar.color} vs header rgb(${below})`);
              if (info.bar.color !== "rgb(11, 16, 20)" && opposite(bar, below)) problems.push(`bar ${info.bar.color} over rgb(${below})`);
            }
          }
          // The clock is 17pt semibold: large text, 3:1 is enough.
          if (out.contrast < 3) problems.push(`clock contrast ${out.contrast}`);
          if (errors.length) problems.push(`page errors: ${errors.slice(0, 2).join(" | ")}`);
          const ok = problems.length === 0;
          if (!ok) failures++;
          results.push({ phone, kind, name, state, ok, problems, theme: info.themeColor, bar: info.bar.color, by: info.bar.by, contrast: out.contrast });
          console.log(`${ok ? "PASS" : "FAIL"} ${phone} ${kind} ${name} ${state}: theme ${info.themeColor}, bar ${info.bar.kind} ${info.bar.color ?? ""} (${info.bar.by}), clock ${out.ink} contrast ${out.contrast}${ok ? "" : " — " + problems.join("; ")}`);
        }
        await browser.close();
      }
    }
  }
  fs.writeFileSync(path.join(outDir, "status-bar.json"), JSON.stringify(results, null, 2));
  console.log(failures ? `${failures} problem(s)` : "All screens pass");
  process.exit(failures ? 1 : 0);
})();
