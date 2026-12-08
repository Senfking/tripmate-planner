# UI harness

This harness opens the app on the local vite dev server as a fake signed-in user, so you can screenshot and click through screens without a real account or database. It intercepts Supabase REST calls and answers them from in-memory fixtures (`harness.cjs`).

The fixture trip has two members:
- **Alex**: the owner, with Revolut, PayPal and IBAN saved.
- **Sam**: a member.

The trip has five THB expenses and settles in AED.

Writes (POST, PATCH, DELETE) update the fixtures. This means flows like adding an expense, ending a trip or saving payment details behave as they would for real.

The e2e suite in `e2e/` is different: it runs against production with a real test account. Use this harness for fast visual checks during development.

## Run

```bash
npx vite --port 5174 --host 127.0.0.1    # in the background
node scripts/ui-harness/shot.cjs /app/trips/:trip/expenses expenses.png
DEVICE="iPhone SE" AS=member node scripts/ui-harness/shot.cjs /app/trips/:trip/expenses sam-se.png
```

## Scripted flows

```js
const { openApp, TRIP } = require("./scripts/ui-harness/harness.cjs");
(async () => {
  const { browser, page, context } = await openApp({ path: `/app/trips/${TRIP}/expenses`, as: "member" });
  await page.getByRole("button", { name: /Pay Alex/ }).click();
  await page.screenshot({ path: "pay.png" });
  await context.setOffline(true);          // test offline behaviour
  await browser.close();
})();
```

## Offline expense flow

`offline-expense.cjs` checks adding an expense with no signal end to end: it goes offline, adds an expense with a receipt photo, checks it waits on the phone, reconnects, checks it synced exactly once with its photo, then simulates a save whose reply is lost and checks the retry doesn't duplicate it. It prints PASS/FAIL per check and exits non-zero on a failure.

```bash
node scripts/ui-harness/offline-expense.cjs ui-shots
DEVICE="iPhone SE" node scripts/ui-harness/offline-expense.cjs ui-shots
```

Like Postgres, the harness answers a plain insert of an existing `id` with 409 / `23505`.

## Top of the screen (iPhone status bar)

`status-bar.cjs` renders the top of every main screen as an installed iPhone app shows it, with the clock, the Dynamic Island and iOS's own gradient drawn in. It covers both kinds of install: older ones, where the page runs under the clock and iOS tints the top in `theme-color`, and newer ones, where iOS paints a solid bar in the colour of the fixed box at the page's top edge. It runs on four phone sizes, at the top of each screen, part way down and further down.

It fails when anything other than the status bar's own colour is behind the clock (that shows as a band), when the bar newer installs get doesn't match the header, or when the clock lacks contrast. It writes one PNG per case to look at, plus `status-bar.json`.

```bash
HARNESS_PHOTO=photo.jpg node scripts/ui-harness/status-bar.cjs ui-shots
DEVICES="iPhone 17 Pro" KINDS=under SCREENS=trips,trip-home node scripts/ui-harness/status-bar.cjs ui-shots
```

`openApp` takes `safeArea: { top, bottom }` (sets `env(safe-area-inset-*)` through Chromium's emulation), `standalone: true` (asks Chromium to match `display-mode: standalone`; the bundled Chromium ignores it, so standalone-only CSS such as the bottom-strip fix can only be checked on a phone) and `photo` (or env `HARNESS_PHOTO`): a local image served for every photo URL, since the sandbox can't reach the real ones. A bright sky at the top is the hard case for a white clock.

## Scanned ticket to itinerary

`ticket-to-itinerary.cjs` scans a stubbed return flight ticket in Add expense and saves it: the expense keeps the purchase date, two flight bookings are created on the travel dates with the photo, the itinerary toast names the first flight, and the expense links to it. The database trigger that adds itinerary items is simulated in the script.

## Entry requirements

`entry-requirements.cjs` enters Thailand on a German passport with the AI answer stubbed the way it came back for a real user (no visa, no arrival card). It checks the TDAC shows up as a to-do on the trip page and in Bookings, the banner opens Visa & entry on it, "Fill in online" goes to the official site, and "Done" clears it everywhere.

```bash
node scripts/ui-harness/ticket-to-itinerary.cjs ui-shots
DEVICE="iPhone SE (3rd gen)" node scripts/ui-harness/entry-requirements.cjs ui-shots
```

## Options

`openApp` takes these options:

| Option | Values | Default |
| --- | --- | --- |
| `path` | any app path | the trip home |
| `as` | `"owner"`, `"member"` | `"owner"` |
| `rich` | extra expenses and bookings | on |
| `paymentMethods` | saved payment details | on |
| `device` | Playwright device name, or `"iPhone Air"` (added in `harness.cjs`). `PHONE_SIZES` lists every current iPhone width, 375 to 440, for size sweeps | iPhone 14 |
| `scale` | device pixel scale. Use 2 for screenshots people will see | 1 |
| `fixtures` | per-table overrides | none |
| `profile` | extra fields on the signed-in profile, e.g. `{ nationality_iso: "DE" }` | none |
| `functions` | edge function replies by name: JSON, or `(body) => JSON`. Others answer `{}` | none |

## Limits

- Edge functions such as receipt scanning are not mocked. Stub them with an extra `page.route` when you need one.
- Realtime is disabled.
- Filters are a small subset of PostgREST: `eq`, `neq`, `in`, `is.null`. Ordering and joins come back exactly as the fixtures are written.
