# Junto: product brief

Read this before feature work. Last updated 2026-12-05.

## What Junto is

A mobile-first PWA for small groups of friends travelling together (typically 2 to 8 people). It is live at junto.pro and runs on Lovable hosting with a Lovable-managed Supabase backend.

The landing page sells one promise: **"Split trip costs in seconds."** You snap a receipt, Junto reads every line and splits it across the group in any currency. Balances stay exact, and at the end everyone settles up in a tap.

Most people use it from the iPhone home screen. Design and test for 375px wide screens (iPhone SE) and for the iPhone 14.

## Strategy (decided Dec 2026)

- **Money is the product.** Build and polish the loop: capture, then split, then settle, then pay.
- **Don't invest in AI trip planning.** ChatGPT and similar tools are commoditising it. Keep the existing planner, itinerary and concierge features working, but don't extend them.
- `ROADMAP.md` covers the AI Copilot and Save-from-social. **Both are parked.**
- Why money comes first:
  - A shared ledger that the whole group trusts is something a chatbot can't replace.
  - Balances only work if every member joins, so the ledger pulls in the rest of the group.
  - Settling up is a reason to come back after the trip.
- The moments we design for:
  - **Festivals and travel abroad:** bad signal, several currencies, and many small purchases.
  - **The end of the trip:** who owes whom, and getting paid.

## The core loop and where it lives

| Step | What the user does | Key code |
| --- | --- | --- |
| Add expense | Opens the add-expense form or quick add, then sets amount, currency, who paid and who it was for. Works with no signal: the expense waits on the phone and syncs later | `src/components/expenses/ExpenseFormModal.tsx`, `QuickAddExpense.tsx`, `src/hooks/useExpenses.ts`, `src/lib/expenseOutbox.ts` |
| Scan receipt | Takes a photo. The `scan-receipt` edge function extracts the merchant, total and line items. A ticket or booking (flight, train, hotel, event) also comes back as travel legs: saving the expense creates one booking per leg with the photo, on the travel date, not the purchase date | `ReceiptScanPanel.tsx`, `src/lib/expenseLineItems.ts`, `src/lib/scannedTravel.ts`, `supabase/functions/scan-receipt` |
| Split | Picks who it was for ("Everyone", "Only me", "Only Sam" or any mix) and a split mode: equal (the default, also after a scan), shares, percent, custom amounts, or by item (offered after a scan, never forced). "Edit" on an expense opens the same form, so all of this can be changed later. Receipt expenses with items are still edited in place on the card | `ExpenseFormModal.tsx`, `ItemSplitPanel.tsx`, `LineItemClaimList.tsx` |
| Currencies | Nothing to do: each expense keeps the exchange rate from when it was entered (`fx_rate`, `fx_base`, `settle_rate`, `settle_currency`), and the trip has one settlement currency | `refresh-exchange-rates` function, `exchange_rate_cache` (only EUR, USD and GBP bases; see CLAUDE.md) |
| Balances | Checks who is up and who is down. The audit sheet explains each number | `BalancesSummary.tsx`, `BalanceAuditSheet.tsx`, `src/lib/settlementCalc.ts` |
| Settle up | Sees the minimum set of transfers and records payments | `SettleUpSection.tsx`, `SettleConfirmDrawer.tsx` |
| Pay | Taps "Pay Sam", which opens Revolut, PayPal or Wise links (PayPal with the amount filled in) or an IBAN to copy | `src/components/payments/PayDrawer.tsx`, `src/lib/paymentMethods.ts`, table `payment_methods` |
| Get paid | Adds their own payment details under More, then "Get paid back" | `PaymentMethodsSheet.tsx`, `src/hooks/usePaymentMethods.ts` |
| End trip | Uses "End trip", which is reversible and admin only. The trip then reads as over and the app nudges everyone to settle | `src/hooks/useTripLifecycle.ts`, `TripDateEditor.tsx`, column `trips.ended_at` |

Other parts of the app still need to keep working but aren't a focus:

- Trip dashboard (`TripHome`) with a bookings timeline.
- Itinerary.
- Ideas.
- Decisions and polls.
- Bookings parsed from emails and PDFs.
- The AI trip builder and concierge.
- Field Guide content (`/guides`).
- Templates.
- Admin (`/app/admin`).

## Decisions already made (don't relitigate)

**Add-expense form**
- The "Paid by" chips put the current user first.
- The "for whom" quick picks are "Everyone", "Only me" and "Only [name]".
- An expense for a single person reads "X owes Y …". A "Paying back?" link turns it into a repayment.
- The default split is **Equal**, including after a receipt scan.

**Offline**
- Every new expense goes through the outbox (`src/lib/expenseOutbox.ts`), with or without signal. The id is generated on the phone, so a retry can never create a duplicate.
- An expense added offline shows straight away as "Waiting to sync" and counts in balances. The balance card says how many aren't synced yet.
- It syncs when the connection returns, when the app comes back to the foreground, when the app is next opened, and on a timer while anything is waiting (every 30 seconds, backing off to 5 minutes on bad signal).
- **Receipt photos offline:** the photo is kept but not read (reading needs the server). The user types the amount; the photo uploads with the expense. Once back online, "Read it" scans the kept photo.
- If the server refuses an expense (for example, the user was removed from the trip), it stays on the phone marked "Couldn't sync" with "Try again" and Delete. It is never dropped silently.
- An unsynced expense can be deleted but not edited. Editing, deleting synced expenses and settling still need a connection.

**Numbers and money**
- Amounts use the UI font (IBM Plex Sans) with `tabular-nums`, not a monospace font.
- Amount inputs show thousands separators.

**Bookings, itinerary and entry**
- Every shared booking with a date is on the itinerary automatically. A database trigger (`sync_booking_to_itinerary`, migration `20261208120000_bookings_feed_itinerary.sql`) creates and updates the items for every way a booking is added; items carry `source_attachment_id` and disappear with the booking or when it is made private. No "add to itinerary?" prompt: a toast says where it landed, with "View".
- Entry: "no visa needed" is never shown as "all clear" while an arrival card is required. Verified arrival cards (Thailand TDAC, SG Arrival Card, Malaysia MDAC, Philippines eTravel, All Indonesia) live in `src/lib/entryForms.ts` and are merged into the AI answer, because the AI misses them. Update that file when a country changes its rules.
- Required entry items are a to-do list in Bookings (Fill in online, Upload, Done). The Bookings banner and the trip page's Travellers card count only what's still to do.

**Trips and payments**
- Trip dates and the end/reopen actions sit behind the date chip on the trip home and in the trip settings.
- Payment details are visible to the owner and to anyone who shares a trip with them (RLS: `shares_trip_with`).

## Build queue (approved 2026-12-05, in this order)

1. **Trip wrap-up card.**
   - Shown when a trip ends, or on demand.
   - Content: total spent, what each person spent, who still owes whom, and the top categories.
   - Rendered as a shareable image (Web Share API with a file, falling back to a download) with a junto.pro link.
   - Purpose: get Junto shared into group chats.
2. **"Remind [name]" via WhatsApp.**
   - From Settle up, the person who is owed taps "Remind" and WhatsApp opens (wa.me or the share sheet).
   - The message is friendly and pre-written: the amount, the trip, and a link that opens the pay screen for that debt.
   - One tap. No automated reminders.

## Shipped

- **Premium look: one icon ink, quiet chips** (Dec 2026). Row icons are one neutral grey; only Junto's own actions stay teal and to-dos amber. Every status label is the same quiet grey pill with a small coloured dot ("Now", "1 to do", "No visa needed", "Live"), with no coloured fills or emoji. The trip home shows place, dates and length as one line instead of chips. The spending bar uses a muted palette, the teal button gradient is one hue, dashed "add" boxes are plain cards, hotel bookings use the same calm panel as flights, and More ends with one Account card (Sign out, Sign out of all devices, Delete account). The Ideas tab's empty state now sends people who already have a trip to that trip instead of asking them to create one. See "Status chips" and "Row icons" in `docs/DESIGN.md`.

- **Dead buttons and silent failures fixed** (Dec 2026). From an audit of every screen: "or add manually" on an empty itinerary opens the form; "Try again" after a failed trip generation restarts it; "Regenerate" with a change uses the change; a destination typed on Trips or a plan's "Regenerate" carries into the builder; template pages' action pill does "Personalize" and "Use this trip" (it covered the page with dead buttons); a shared plan's pill says "Plan your own". Removed: "Edit day" (did nothing) and the "Upgrade to Pro / Coming soon" card. Failed votes, polls, route stops, shared gear, comments, ideas and settings now say so (and keep what you typed) instead of failing silently. Joining a trip you're already in opens it. Known gap: removing or swapping activities in a saved AI plan isn't saved yet.

- **Tickets land in the itinerary, entry to-dos, date picker** (Dec 2026). Scanning a flight ticket as an expense now creates the flight bookings on the travel dates, and every booking shows up in the itinerary by itself (existing bookings were backfilled). Entering Thailand shows the TDAC arrival card as a required to-do with a link to the official site; the Bookings banner opens it directly. The expense date chip opens a real calendar (month and year can be changed). Also fixed: pop-ups inside sheets (calendar, currency list, menus) opened behind the sheet; saving while a scanned amount was still counting up saved the wrong amount. Checks: `scripts/ui-harness/ticket-to-itinerary.cjs`, `entry-requirements.cjs`.

- **Add expenses with no signal** (Dec 2026). New expenses save on the phone first and sync automatically; client-generated ids make retries safe. Receipt photos are kept and uploaded later, without the scan. Pending expenses show "Waiting to sync" and the balance card says they're included. See "Offline" under decisions. The trip home's money card counts unsynced expenses too.
- **Polish: iPhone status bar and icon tiles** (Dec 2026). The app uses iOS's normal status bar, coloured to match each screen, which removes the iOS 26 blur under the clock. Row icons are colour-tinted tiles, one colour per kind of thing, shared by Expenses, Bookings and the trip home. Bookings has one "Add booking" button that opens a sheet (upload, photo, type it in, keep private). Conventions in `docs/DESIGN.md`.

- **Split fixes: "Only Sam" and editing the split** (Dec 2026). An expense paid by one person and owed in full by another now shows "you owe" for them, not "not involved" (a new expense's split could be missed until a reload). Opening Edit no longer re-splits an expense equally across everyone, and Edit opens the full form, so who's in the split, shares and exact amounts can all be changed. The card shows "Only Sam", "Equal" or "Custom amounts". Regression check: `scripts/ui-harness/split-edit.cjs`.

- **Bare icons and a clean top of the screen** (Dec 2026). Row icons are the coloured icon alone, with no tile behind it. The iPhone status bar now matches the top of each screen with a clean edge instead of iOS 26's blur: white on trip sections (whose header now stays pinned), teal over the teal headers, light grey elsewhere. One toast style (sonner) everywhere.

- **Clean top of the screen, for real** (Dec 2026). On phones the page now scrolls below a solid light strip under the clock, so iOS 26 never has anything to blur there: the top looks like a native app (black clock on the screen's own light colour). The teal headers and the trip photo are rounded cards with margins. Also fixed: full-screen overlays opened from the trip home or a trip section (photo crop, trip builder) could open in the wrong place after scrolling. Check: `scripts/ui-harness/status-bar.cjs`.

- **Polish pass: no icon boxes anywhere, motion, cleaner details** (Dec 2026). Empty states, promo rows and trip results show bare icons. Buttons and cards press down slightly; screens slide in with iOS's easing; opened rows drop in. The bottom nav's active tab is just teal. "Happening now" is readable on the cover photo. On phones, feedback moved from the floating side tab to More. A new build now applies straight away if it arrives right after opening the app.

- **Full screen, edge to edge, no bands under the clock** (Dec 2026). Replaces the solid strip above. Screens fill the phone top to bottom again: the teal tab headers and the trip photo run up behind the clock at full width, and the app reaches the bottom edge in older installs (iOS 26 left a strip there). The status bar takes the colour of what is behind it, and only one flat colour is ever there, so iOS's tint can't show as a band. The trip photo stretches when pulled down and moves slower than the page. Follow-up the same day: nothing is pinned to the top any more. A teal bar that filled in on scroll was removed at the founder's request; headers scroll away and content runs up under iOS's own status bar. Opening the app slowly now shows the Home Screen icon with a light sweeping across it instead of a spinner. Check: `scripts/ui-harness/status-bar.cjs`, which draws the top of every screen the way the iPhone shows it.

- **Sign out and delete account really sign you out; bookings in date order** (Dec 2026). Signing out (and deleting the account) now always removes the session from the phone and reloads on the sign-in page; before, a failed server call left the session stored and the next launch signed the person straight back in. Cached trip data is cleared too, so the next account on that phone sees nothing of the last one. Google sign-in asks Google to show its account chooser (`prompt=select_account`), so someone can switch accounts. Bookings: flights, hotels, activities and transport are in date order with the next one first; finished ones sit under "Past" in each section. The booking "⋯" menu opens as a sheet from the bottom on phones (the dropdown got cut off at the screen edge, and its category submenu with it).

## Open questions

- **Payment details visibility.** Fine for friend groups. If trips start being shared with large or public groups, limit IBAN visibility to people you have actually split an expense with.
- **Monetisation.** Not decided. The More page has a Free/Pro badge, and "Upgrade to Pro" only shows a "Coming soon" toast; nothing is gated. Don't add paywalls without asking the founder.
