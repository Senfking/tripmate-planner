#!/usr/bin/env node
/*
 * A scanned flight ticket becomes bookings on the travel dates:
 *   1. Scan a return ticket in Add expense (scan-receipt is stubbed with two
 *      legs, bought today, flying 10 and 15 Dec).
 *   2. Save. The expense keeps the purchase date.
 *   3. Two flight bookings are created with the ticket photo, on the travel
 *      dates, outbound and return, with the price on the first.
 *   4. No "add to itinerary?" prompt; a toast says where it landed (the
 *      database trigger is simulated: it adds the itinerary items).
 *   5. The expense is linked to the first flight, with the exact amount even
 *      when saved while the scanned amount is still counting up.
 *
 *   node scripts/ui-harness/ticket-to-itinerary.cjs [outDir]
 * Env: DEVICE="iPhone 16"  SCALE=2
 */
const fs = require("fs");
const path = require("path");
const { openApp, TRIP } = require("./harness.cjs");

const outDir = process.argv[2] || "ui-shots";
fs.mkdirSync(outDir, { recursive: true });
const device = process.env.DEVICE || "iPhone 16";
const scale = Number(process.env.SCALE || 2);
const tag = device.replace(/\s+/g, "-").toLowerCase();
const shot = (page, name) => page.screenshot({ path: path.join(outDir, `${tag}-ticket-${name}.png`) });

let failed = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"}  ${label}`); if (!ok) failed++; };
async function waitFor(fn, ms = 6000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 200)); }
  return false;
}

const SCAN = {
  title: "Bangkok Airways",
  amount: 2118.01,
  currency: "AED",
  date: "2026-12-08",
  category: "transport",
  notes: "• BKK to USM, Thu 10 Dec 08:05 (PG123)\n• USM to BKK, Tue 15 Dec 20:40 (PG182)",
  line_items: [],
  travel: [
    { kind: "flight", title: null, provider: "Bangkok Airways", reference: "X7K2QP", number: "PG123", from: "Bangkok (BKK)", to: "Koh Samui (USM)", date: "2026-12-10", end_date: null, depart_time: "08:05", arrive_time: "09:10", arrives_next_day: false },
    { kind: "flight", title: null, provider: "Bangkok Airways", reference: "X7K2QP", number: "PG182", from: "Koh Samui (USM)", to: "Bangkok (BKK)", date: "2026-12-15", end_date: null, depart_time: "20:40", arrive_time: null, arrives_next_day: false },
  ],
};

(async () => {
  const { browser, page, fixtures, errors } = await openApp({ path: `/app/trips/${TRIP}/expenses`, device, scale });
  fixtures.attachments = fixtures.attachments || [];
  fixtures.itinerary_items = fixtures.itinerary_items || [];
  const uploads = [];

  await page.route("**/functions/v1/scan-receipt", (r) => r.fulfill({ json: SCAN }));
  await page.route("**/storage/v1/object/trip-attachments/**", (r) => {
    if (r.request().method() === "POST") uploads.push(new URL(r.request().url()).pathname);
    return r.fulfill({ json: { Key: "ok" } });
  });
  // Stand-in for the database trigger: an attachment with booking_data gets
  // its itinerary item on the travel date.
  await page.route("**/rest/v1/attachments*", async (r) => {
    if (r.request().method() === "POST") {
      const body = JSON.parse(r.request().postData() || "{}");
      const bd = body.booking_data;
      if (bd?.flight_date) {
        fixtures.itinerary_items.push({
          id: `item-${body.id}`, trip_id: TRIP, day_date: bd.flight_date, start_time: bd.departure_time ? `${bd.departure_time}:00` : null,
          end_time: null, title: `Flight ${bd.departure.replace(/\s*\(.*\)/, "")} → ${bd.destination.replace(/\s*\(.*\)/, "")}`,
          location_text: bd.departure, notes: null, status: "booked", sort_order: 0, created_by: body.created_by,
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(), source_attachment_id: body.id, source_slot: "leg",
        });
      }
    }
    return r.fallback();
  });

  const photo = path.join(outDir, "ticket-fixture.png");
  await page.screenshot({ path: photo, clip: { x: 0, y: 0, width: 300, height: 400 } });

  await page.getByRole("button", { name: /^Add expense$/ }).first().click();
  await page.getByText("Add expense", { exact: true }).first().waitFor();
  await page.locator('input[type="file"][accept*="pdf"]').last().setInputFiles(photo);
  check(await page.getByText(/goes into Bookings and the itinerary/).first().waitFor({ timeout: 8000 }).then(() => true, () => false), "scan summary says the ticket goes into Bookings");
  await shot(page, "1-scanned");
  await page.getByRole("button", { name: /^Add expense ·/ }).click();

  const made = await waitFor(() => fixtures.attachments.filter((a) => a.booking_data?.source === "expense_scan").length === 2, 8000);
  check(made, "two flight bookings created");
  const legs = fixtures.attachments.filter((a) => a.booking_data?.source === "expense_scan");
  const out = legs.find((a) => a.booking_data.flight_number === "PG123");
  const ret = legs.find((a) => a.booking_data.flight_number === "PG182");
  check(out?.booking_data.flight_date === "2026-12-10" && ret?.booking_data.flight_date === "2026-12-15", "bookings are on the travel dates, not the purchase date");
  check(out?.booking_data.direction === "outbound" && ret?.booking_data.direction === "return", "outbound and return");
  check(out?.type === "flight" && out?.title === "Bangkok Airways PG123", "booking type and title");
  check(/AED 2,118\.01/.test(out?.booking_data.total_price || "") && !ret?.booking_data.total_price, "price on the first leg only");
  check(!out?.booking_data.check_out, "a leg carries no check-out (it would read as a return)");
  check(uploads.length === 2 && legs.every((a) => a.file_path && a.file_path.startsWith(`trips/${TRIP}/${a.id}/`)), "ticket photo stored with each booking");

  const expense = fixtures.expenses.find((e) => e.title === "Bangkok Airways");
  check(expense?.incurred_on === "2026-12-08", "expense keeps the purchase date");
  // Saving right after the scan must not catch the amount mid count-up.
  check(Number(expense?.amount) === 2118.01, `expense amount is exact (${expense?.amount})`);
  check(await waitFor(() => expense?.itinerary_item_id === `item-${out?.id}`), "expense linked to the first flight");

  check(!(await page.getByText(/Add to itinerary\?/i).isVisible().catch(() => false)), "no add-to-itinerary prompt");
  check(await page.getByText("Added to the itinerary").first().waitFor({ timeout: 5000 }).then(() => true, () => false), "toast: added to the itinerary");
  check(await page.getByText(/Flight Bangkok → Koh Samui · Thu 10 Dec · 08:05 and 1 more/).first().isVisible().catch(() => false), "toast names the flight and day");
  await shot(page, "2-saved");

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
