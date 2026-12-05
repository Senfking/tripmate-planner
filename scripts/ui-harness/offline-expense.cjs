#!/usr/bin/env node
/*
 * Offline expense flow, end to end in the harness:
 *   1. Go offline, add an expense with a receipt photo. It shows as
 *      "Waiting to sync" and nothing reaches the server.
 *   2. Come back online. It syncs once, with its splits and photo.
 *   3. A save whose reply is lost (server saved it, phone never heard back)
 *      is retried without creating a duplicate.
 *
 *   node scripts/ui-harness/offline-expense.cjs [outDir]
 * Env: DEVICE="iPhone SE"  SCALE=2
 * Exits non-zero if a check fails. Screenshots go to outDir (default ./ui-shots).
 */
const fs = require("fs");
const path = require("path");
const { openApp, TRIP } = require("./harness.cjs");

const outDir = process.argv[2] || "ui-shots";
fs.mkdirSync(outDir, { recursive: true });
const device = process.env.DEVICE || "iPhone 14";
const tag = device.replace(/\s+/g, "-").toLowerCase();
const shot = (page, name) => page.screenshot({ path: path.join(outDir, `${tag}-${name}.png`) });

let failed = 0;
function check(ok, label) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}

async function waitFor(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

async function addExpense(page, { amount, title, photo }) {
  await page.getByRole("button", { name: /^Add expense$/ }).first().click();
  await page.getByText("Add expense", { exact: true }).first().waitFor();
  if (photo) {
    await page.locator('input[type="file"][accept*="pdf"]').last().setInputFiles(photo);
    await page.getByText("Photo saved").waitFor({ timeout: 5000 });
  }
  await page.locator('input[inputmode="decimal"]').first().fill(String(amount));
  const titleInput = page.getByPlaceholder(/What was it|Description|e\.g\./i).first();
  if (await titleInput.count()) await titleInput.fill(title);
  else await page.locator('input[type="text"]').nth(1).fill(title);
}

(async () => {
  const { browser, context, page, fixtures, errors } = await openApp({
    path: `/app/trips/${TRIP}/expenses`,
    device,
    scale: Number(process.env.SCALE || 2),
  });
  const before = fixtures.expenses.length;
  const uploads = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/storage/v1/object/receipt-images/")) uploads.push(r.url());
  });

  // A "receipt" photo: any image works; the form compresses it.
  const photo = path.join(outDir, "receipt-fixture.png");
  await page.screenshot({ path: photo, clip: { x: 0, y: 0, width: 300, height: 400 } });

  // 1. Offline add
  await context.setOffline(true);
  await page.waitForTimeout(300);
  await shot(page, "1-offline");
  check(await page.getByText("You can still add expenses.").isVisible(), "offline status card shows");

  await addExpense(page, { amount: 450, title: "Beach bar", photo });
  check(await page.getByText("No signal. It saves on your phone").isVisible(), "form says it saves on the phone");
  await shot(page, "2-form-offline");
  await page.getByRole("button", { name: /^Add expense ·/ }).click();
  check(await page.getByText("Saved on your phone").first().waitFor({ timeout: 4000 }).then(() => true, () => false), "toast: saved on your phone");
  await page.waitForTimeout(600);
  check(await page.getByText("Waiting to sync").first().isVisible(), "row shows Waiting to sync");
  check(await page.getByText(/Includes 1 expense not synced yet/).isVisible(), "balance card says it includes 1 unsynced");
  check(fixtures.expenses.length === before, "nothing reached the server while offline");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("junto-expense-outbox-v1") || "[]"));
  check(stored.length === 1 && stored[0].expense.title === "Beach bar", "expense is stored on the device");
  await shot(page, "3-pending");
  await page.getByText("Beach bar").first().click();
  await page.waitForTimeout(300);
  await shot(page, "4-pending-expanded");
  await page.getByText("Beach bar").first().click();

  // 2. Back online: syncs automatically, exactly once
  await context.setOffline(false);
  const synced = await waitFor(() => fixtures.expenses.some((e) => e.title === "Beach bar"));
  check(synced, "syncs when the connection returns");
  await page.waitForTimeout(1200);
  const rows = fixtures.expenses.filter((e) => e.title === "Beach bar");
  check(rows.length === 1, `exactly one server row (got ${rows.length})`);
  const id = rows[0]?.id;
  check(fixtures.expense_splits.filter((s) => s.expense_id === id).length === 2, "splits saved once");
  check(uploads.some((u) => u.includes(`${TRIP}/${id}.`)), "receipt photo uploaded to its fixed path");
  check(!!rows[0]?.receipt_image_path, "expense links the uploaded photo");
  check(!(await page.getByText("Waiting to sync").count()), "pending marker gone after sync");
  const left = await page.evaluate(() => localStorage.getItem("junto-expense-outbox-v1"));
  check(left === null, "outbox empty after sync");
  await shot(page, "5-synced");

  // 3. Reply lost: the server saves the expense but the phone sees a dropped
  //    connection. The retry must not create a second copy.
  let dropped = false;
  await page.route("**/rest/v1/expenses*", async (route) => {
    const req = route.request();
    if (!dropped && req.method() === "POST") {
      dropped = true;
      const body = JSON.parse(req.postData() || "{}");
      fixtures.expenses.push({ created_at: new Date().toISOString(), ...body });
      return route.abort("connectionreset");
    }
    return route.fallback();
  });
  await addExpense(page, { amount: 120, title: "Ice" });
  await page.getByRole("button", { name: /^Add expense ·/ }).click();
  await page.waitForTimeout(800);
  check(dropped, "first save lost its reply");
  check(await page.getByText("Saved on your phone").first().waitFor({ timeout: 4000 }).then(() => true, () => false), "user is told it's saved on the phone");
  // Trigger a retry the way the app does on resume.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await waitFor(async () => (await page.evaluate(() => localStorage.getItem("junto-expense-outbox-v1"))) === null);
  const ice = fixtures.expenses.filter((e) => e.title === "Ice");
  check(ice.length === 1, `retry did not duplicate (server rows: ${ice.length})`);
  check(fixtures.expense_splits.filter((s) => s.expense_id === ice[0]?.id).length === 2, "retry saved the splits once");
  await page.waitForTimeout(800);
  await shot(page, "6-after-retry");

  if (errors.length) console.log("Page errors:\n" + errors.slice(0, 5).join("\n"));
  await browser.close();
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
