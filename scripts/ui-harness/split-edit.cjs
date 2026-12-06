#!/usr/bin/env node
/*
 * "I paid, Sam owes all of it", then change the split later:
 *   1. Alex adds 1,000 paid by Alex with "Only Sam". Sam's share is 1,000.
 *   2. Sam's phone shows "you owe" with Sam in "Per person" (not "not involved").
 *   3. Alex taps Edit: the full form opens with "Only Sam" still selected,
 *      and nothing is saved just by opening it.
 *   4. Alex switches to Amounts, Everyone, 300 / 700 and saves. The split
 *      is stored as custom 300 / 700 and the card shows the new shares.
 *
 *   node scripts/ui-harness/split-edit.cjs [outDir]
 * Env: DEVICE="iPhone 16"  SCALE=2
 */
const fs = require("fs");
const path = require("path");
const { openApp, buildFixtures, TRIP, U1, U2 } = require("./harness.cjs");

const outDir = process.argv[2] || "ui-shots";
fs.mkdirSync(outDir, { recursive: true });
const device = process.env.DEVICE || "iPhone 16";
const scale = Number(process.env.SCALE || 2);
const tag = device.replace(/\s+/g, "-").toLowerCase();
const shot = (page, name) => page.screenshot({ path: path.join(outDir, `${tag}-split-${name}.png`) });

let failed = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"}  ${label}`); if (!ok) failed++; };

async function waitFor(fn, ms = 6000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 200)); }
  return false;
}

(async () => {
  // 1. Alex adds the expense
  const alex = await openApp({ path: `/app/trips/${TRIP}/expenses`, device, scale });
  const { page, fixtures } = alex;
  await page.getByRole("button", { name: /^Add expense$/ }).first().click();
  await page.locator('input[inputmode="decimal"]').first().fill("1000");
  await page.getByPlaceholder(/What was it/).fill("Cash loan");
  await page.getByRole("button", { name: "Only Sam" }).click();
  await shot(page, "1-add-only-sam");
  await page.getByRole("button", { name: /^Add expense ·/ }).click();
  const saved = await waitFor(() => fixtures.expenses.some((e) => e.title === "Cash loan")
    && fixtures.expense_splits.some((s) => fixtures.expenses.find((e) => e.title === "Cash loan")?.id === s.expense_id));
  check(saved, "expense saved");
  const exp = fixtures.expenses.find((e) => e.title === "Cash loan");
  const splitsOf = () => fixtures.expense_splits.filter((s) => s.expense_id === exp?.id);
  check(splitsOf().length === 1 && splitsOf()[0].user_id === U2 && Number(splitsOf()[0].share_amount) === 1000, "Sam owes the full 1,000");

  // 2. Sam's phone
  const sam = await openApp({
    path: `/app/trips/${TRIP}/expenses`, device, scale, as: "member",
    fixtures: { expenses: fixtures.expenses, expense_splits: fixtures.expense_splits },
  });
  const samRow = sam.page.getByRole("button", { name: /Cash loan/ }).first();
  check(await samRow.getByText("you owe").isVisible().catch(() => false), "Sam sees 'you owe'");
  await samRow.click();
  await sam.page.waitForTimeout(400);
  check(await sam.page.getByText("Only Sam").first().isVisible().catch(() => false), "split reads 'Only Sam'");
  check(!(await samRow.getByText("not involved").count()), "Sam is not shown as 'not involved'");
  await shot(sam.page, "2-sam-view");
  await sam.browser.close();

  // 3. Alex opens Edit: full form, split kept, nothing saved
  await page.waitForTimeout(800);
  const writesBefore = [];
  page.on("request", (r) => { if (r.method() !== "GET" && /replace_expense_splits|expense_splits/.test(r.url())) writesBefore.push(r.url()); });
  await page.getByRole("button", { name: /Cash loan/ }).first().click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /^Edit$/ }).first().click();
  await page.getByText("Edit expense", { exact: true }).waitFor({ timeout: 4000 });
  await page.waitForTimeout(600);
  check(writesBefore.length === 0, "opening Edit saves nothing");
  check(await page.getByRole("button", { name: "Only Sam" }).getAttribute("aria-pressed") === "true", "Edit keeps 'Only Sam'");
  await shot(page, "3-edit-open");

  // 4. Switch to amounts 300 / 700
  await page.getByRole("tab", { name: "Amounts" }).or(page.getByRole("button", { name: "Amounts" })).first().click();
  await page.getByRole("button", { name: "Everyone" }).click();
  await page.getByLabel("Alex share").fill("300");
  await page.getByLabel("Sam share").fill("700");
  await shot(page, "4-edit-amounts");
  await page.getByRole("button", { name: /^Save changes/ }).click();
  const updated = await waitFor(() => splitsOf().length === 2);
  check(updated, "new split saved");
  const by = Object.fromEntries(splitsOf().map((s) => [s.user_id, Number(s.share_amount)]));
  check(by[U1] === 300 && by[U2] === 700, `split is 300 / 700 (got ${JSON.stringify(by)})`);
  check(fixtures.expenses.find((e) => e.id === exp.id)?.split_type === "custom", "split type saved as custom");
  await page.waitForTimeout(800);
  const row = page.getByRole("button", { name: /Cash loan/ }).first();
  check(await row.getByText(/700/).first().isVisible().catch(() => false), "card shows the new shares");
  await shot(page, "5-after-save");

  if (alex.errors.length) console.log("Page errors:\n" + alex.errors.slice(0, 5).join("\n"));
  await alex.browser.close();
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
