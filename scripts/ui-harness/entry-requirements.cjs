#!/usr/bin/env node
/*
 * Entering Thailand on a German passport: no visa, but the TDAC arrival card
 * is required. The AI answer is stubbed the way it came back for a real
 * user: "no visa", passport only, no arrival card.
 *   1. The trip page's Travellers card says "No visa needed · TDAC required".
 *   2. Bookings shows a banner naming the TDAC.
 *   3. Tapping it opens Visa & entry (even when collapsed) and lands on the
 *      TDAC to-do, with a "Fill in online" link to the official site.
 *   4. "Done" moves it to Done and the banner goes away.
 *   5. The Travellers card then says "No visa needed · TDAC done".
 *
 *   node scripts/ui-harness/entry-requirements.cjs [outDir]
 * Env: DEVICE="iPhone 16"  SCALE=2
 */
const fs = require("fs");
const path = require("path");
const { openApp, buildFixtures, TRIP } = require("./harness.cjs");

const outDir = process.argv[2] || "ui-shots";
fs.mkdirSync(outDir, { recursive: true });
const device = process.env.DEVICE || "iPhone 16";
const scale = Number(process.env.SCALE || 2);
const tag = device.replace(/\s+/g, "-").toLowerCase();
const shot = (page, name) => page.screenshot({ path: path.join(outDir, `${tag}-entry-${name}.png`) });

let failed = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"}  ${label}`); if (!ok) failed++; };
async function waitFor(fn, ms = 6000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 200)); }
  return false;
}

// What the AI returned for a real trip: correct on the visa, silent on the TDAC.
const AI_ANSWER = {
  summary: "A visa is typically not required for German passport holders visiting Thailand for tourism for stays of up to 60 days.",
  visa_required: "no",
  documents_needed: [
    { name: "Passport", description: "Valid for at least 6 months beyond your planned departure.", mandatory: true },
    { name: "Proof of onward travel", description: "A return or onward ticket may be checked on arrival.", mandatory: false },
  ],
  passport_validity: "Typically valid for at least 6 months beyond your planned departure date.",
  entry_form_required: null,
  embassy_url: "https://www.auswaertiges-amt.de/en/",
  additional_notes: [],
  confidence: "high",
};

(async () => {
  const base = buildFixtures();
  const { browser, page, fixtures, errors } = await openApp({
    path: `/app/trips/${TRIP}`, device, scale,
    profile: { nationality_iso: "DE" },
    fixtures: {
      trips: { ...base.trips, destination_country_iso: "TH" },
      trip_traveller_passports: [],
      trip_entry_requirement_acknowledgments: [],
    },
    functions: { "get-entry-requirements": AI_ANSWER },
  });

  // Trip page: the Travellers card names the TDAC.
  const card = page.getByText(/No visa needed · TDAC required/);
  check(await waitFor(() => card.isVisible(), 8000), "Travellers card: no visa, TDAC required");
  if (await card.isVisible().catch(() => false)) await card.scrollIntoViewIfNeeded();
  await shot(page, "1-trip-card");
  const tripUrl = page.url();

  await page.goto(`${tripUrl}/bookings`, { waitUntil: "networkidle" }).catch(() => {});
  const banner = page.getByRole("button", { name: /To do: Thailand Digital Arrival Card \(TDAC\)/ });
  check(await waitFor(() => banner.isVisible()), "Bookings banner names the TDAC");
  await shot(page, "2-banner");

  // Collapse Visa & entry, then tap the banner: it must open again.
  const visaHeader = page.locator("#visa-entry-section > button").first();
  if (await visaHeader.isVisible().catch(() => false)) await visaHeader.click();
  await page.waitForTimeout(300);
  await banner.click();
  await page.waitForTimeout(900);
  const todo = page.locator('[data-entry-todo="first"]');
  check(await todo.isVisible(), "banner opens Visa & entry");
  check(/TDAC/.test(await todo.innerText()), "lands on the TDAC to-do");
  const box = await todo.boundingBox();
  const vh = page.viewportSize().height;
  check(!!box && box.y >= 0 && box.y + Math.min(box.height, 120) <= vh, "to-do is on screen after the tap");
  const fill = todo.getByRole("link", { name: /Fill in online/ });
  check((await fill.getAttribute("href")) === "https://tdac.immigration.go.th", "Fill in online goes to the official TDAC site");
  await shot(page, "3-todo");

  // Header must not say "all clear" while the TDAC is outstanding.
  const section = await page.locator("#visa-entry-section").innerText();
  check(!/all clear/i.test(section), "no 'all clear' while the TDAC is to do");
  check(/No visa/i.test(section), "still says no visa is needed");

  await todo.getByRole("button", { name: /^Done$/ }).click();
  check(await waitFor(async () => !(await banner.isVisible())), "Done clears the banner");
  check(await waitFor(async () => /Done/.test(await page.locator("#visa-entry-section").innerText())), "TDAC moves to Done");
  check(fixtures.trip_entry_requirement_acknowledgments.some((a) => /TDAC/.test(a.requirement_name)), "Done is saved");
  await shot(page, "4-done");

  // Back on the trip page the card agrees. The reload reads the saved query
  // cache, which is written at most once a second.
  await page.waitForTimeout(1200);
  await page.goto(tripUrl, { waitUntil: "networkidle" }).catch(() => {});
  const ready = page.getByText(/No visa needed · TDAC done/);
  check(await waitFor(() => ready.isVisible(), 8000), "Travellers card after Done: no visa, TDAC done");
  if (await ready.isVisible().catch(() => false)) await ready.scrollIntoViewIfNeeded();
  await shot(page, "5-trip-card-ready");

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await browser.close();
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
