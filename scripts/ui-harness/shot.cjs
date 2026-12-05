#!/usr/bin/env node
/*
 * Screenshot one screen.
 *   node scripts/ui-harness/shot.cjs [path] [out.png]
 *   node scripts/ui-harness/shot.cjs /app/trips/:trip/expenses expenses.png
 * ":trip" is replaced with the fixture trip id.
 * Env: AS=member  DEVICE="iPhone SE"  RICH=0  NOPM=1  SCALE=2  FULL=0
 */
const { openApp, TRIP } = require("./harness.cjs");

(async () => {
  const path = (process.argv[2] || "/app/trips/:trip").replace(":trip", TRIP);
  const out = process.argv[3] || "shot.png";
  const { browser, page, errors } = await openApp({
    path,
    as: process.env.AS === "member" ? "member" : "owner",
    rich: process.env.RICH !== "0",
    paymentMethods: !process.env.NOPM,
    device: process.env.DEVICE || "iPhone 14",
    scale: Number(process.env.SCALE || 1),
  });
  await page.screenshot({ path: out, fullPage: process.env.FULL !== "0" });
  if (errors.length) console.log("Page errors:\n" + errors.slice(0, 5).join("\n"));
  console.log(`Saved ${out}`);
  await browser.close();
})();
