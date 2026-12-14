# Junto: design guide

How Junto should look and feel. The visual reference is `/design-system` (`src/pages/DesignSystem.tsx`). This file is the short version, plus the conventions the money screens settled on in Dec 2026. Where the two differ, **this file wins**. For example, the design-system page still shows `font-mono` balances; those samples are out of date.

Hard UI rules (destructive actions, edit actions, skeleton loading, empty states, modals at 375px) live in `CLAUDE.md` and still apply.

## Principles

1. **Calm and clean.** White cards on a soft slate background. No gradients behind content. No colored side borders on rows. Use color only where it means something.
2. **One obvious next step per screen.** Each screen gets one teal primary button. Everything else is outline, ghost or a text link.
3. **Plain words.** Write "You owe Sam", not "Outstanding liability". Use first names, and the full name only when two people share a first name. Keep sentences short and friendly. Never blame the user in an error.
4. **Thumb first.** Primary actions sit at the bottom of a drawer. Tap targets are at least 40px tall (`h-10`), and full-width CTAs are `h-12`.
5. **Numbers are the hero.** Show amounts big, exact and aligned. Never make the user do maths.

## Color

| Role | Value | Use |
| --- | --- | --- |
| Primary (teal) | `#0D9488` (`--primary`), hover `#0F766E` | Primary buttons, active chips, links, focus ring (`ring-[#0D9488]/30`) |
| Background | `#F1F5F9` (`--background`) | App canvas. Set on `html`/`body` too, for the iOS home-indicator area |
| Card | `bg-card` (white) + `border-border` | Every grouped block |
| Text | `text-foreground`, `text-muted-foreground` | Body text and secondary text |
| Positive money | `text-emerald-600` | "Owes you", "you lent", "All settled ✓" |
| You owe | `text-amber-600` | Money the user owes. Amber, not red: owing isn't an error, and red means destructive |
| Warning | `amber-*` | Rare. Prefer a neutral info box with a clear sentence |
| Destructive | `text-destructive` / red + `Trash2` | Delete, always behind a confirmation |
| Icon ink | `text-slate-500` (`dark:text-slate-400`) | Every row icon, whatever its kind (see Row icons) |
| Spending bar | muted palette in `src/lib/expenseCategories.ts` (deep teal, clay, dusty blue, mauve, lavender, stone) | Only the spending bar and its legend. No neon hues anywhere else |

Dark mode tokens exist (`.dark` in `src/index.css`). New screens use the tokens (`bg-card`, `text-foreground`, `border-border`) rather than raw greys, so they keep working in dark mode.

## Type

- **Font:** IBM Plex Sans for everything, including numbers. Use IBM Plex Mono only for code-like content, such as receipt line items in the scan view or booking references.
- **Numbers:** add `tabular-nums` (in `index.css` it maps to tabular and lining figures). Amount inputs show thousands separators (`1,234.50`).
- **Sizes in use on the mobile money screens:**

| Element | Style |
| --- | --- |
| Meta / labels | `text-[11px]`–`text-[12px]`, `font-medium`/`font-semibold`, `text-muted-foreground` |
| Body / rows | `text-[13px]`–`text-[14.5px]` |
| Buttons | `text-[13px]` (pill), `text-[15px] font-semibold` (full-width CTA) |
| Hero amount | `text-[32px] font-bold tracking-tight tabular-nums` |

- **Uppercase eyebrow labels:** `text-[10px] font-semibold uppercase tracking-[0.15em]`. Use them sparingly.
- **Inputs:** 16px on mobile, so iOS doesn't zoom in.

## Shape and depth

- **Radius:**
  - Cards and lists: `rounded-2xl`.
  - Inputs and full-width buttons: `rounded-xl`.
  - Chips, pills, avatars and small buttons: `rounded-full`.
- **Depth:** borders over shadows. A card is `rounded-2xl border border-border bg-card`; a card that is tapped as a whole may add a soft lift, `shadow-[0_1px_8px_rgba(15,23,42,0.05)]`, and `active:scale-[0.99]`.
- **Buttons:** the teal gradient (`--gradient-primary`) is one hue, light to dark from top to bottom. Never mix teal with blue or purple in a fill.
- **No dashed boxes.** An empty slot or "add" tile is a normal card with a teal `Plus`, not a dashed teal outline.
- **Lists:** one bordered container with `divide-y`, not a separate card per row.

## Components and patterns

- **Overlays:**
  - Use a **Drawer** (vaul, `@/components/ui/drawer`) on mobile for forms and actions.
  - Use a Dialog only for short confirmations.
  - Drawers use `max-h-[94dvh]` with an inner `overflow-y-auto`. The CTA goes in a sticky footer with `pb-[calc(env(safe-area-inset-bottom)+1rem)]`.
  - Layers: Drawer, Dialog and Sheet sit at `z-[10000]`/`z-[10001]`, alert dialogs at `z-[10010]`/`z-[10011]`, and floating layers (popover, select, dropdown, tooltip, hover card) at `z-[10050]`, so a menu opened inside a sheet is always on top. Never pass a lower `z-*` to their content: that is how the expense date picker "did nothing".
- **Date picker:** a chip showing "Today", "Yesterday" or "Wed 9 Dec" with a chevron. On phones, tapping it opens the calendar inline in the sheet (a popover clips on small screens); on desktop, a popover. The calendar header is ‹ December 2026 › and tapping the month opens a month grid with year arrows. Quick chips (Today, Yesterday) sit under it. Choosing a day closes it.
- **Status chips** (`StatusChip` in `src/components/ui/StatusChip.tsx`): the one style for read-only labels such as "Now", "In 8 days", "1 to do", "No visa needed", "You're going" and "Live".
  - A quiet grey pill (`bg-foreground/[0.055]`, ink text, `h-[22px]`, or `h-7` with `size="md"`). Status is a small dot in front: teal `accent`, amber `attention`, emerald `positive`, red `critical`, red pulsing `live`. No tone means no dot.
  - Never a coloured fill, coloured border, coloured text or icon inside a chip, and no emoji. A screen full of chips should read as calm text.
  - On photos use `onDark`: dark frosted glass (`bg-black/35 backdrop-blur-md`) that stays readable on bright and dark covers.
  - Booking references keep their monospace `RefChip`.
- **Facts line:** facts about one thing (place, dates, length) are one line of muted text joined by `·`, not a row of bordered chips. Each fact carries its own dot and the row is clipped so a wrapped line never starts or ends on a dot (see the trip home).
- **Choice chips:**
  - Single choice uses `role="radio"`. An active chip has a teal fill or ring, and an inactive one is outline.
  - Person chips are `h-10` with an `h-7` avatar, and the name sits in a `leading-none` span so it centres vertically.
- **Segmented control:** a full-width row with `role="tablist"`. Buttons use `flex-auto whitespace-nowrap` so it never overflows at 320–375px.
- **Editing an expense:** "Edit" opens the same form used to add it, pre-filled, including who is in the split ("Everyone" / "Only me" / "Only Sam" chips) and the split mode. Opening it never saves anything. Only receipt expenses with line items are edited in place on the card, because their claims live there. The card's split label reads "Only Sam", "Equal" or "Custom amounts".
- **Summary box:** a short sentence that says what happens, e.g. "Sam owes you 420 AED". Use it instead of warning banners.
- **Icons:** Lucide only, at `h-3.5 w-3.5` inline and `h-4 w-4` in buttons. A row's leading icon is a row icon.
- **Row icons** (`RowIcon` in `src/components/ui/RowIcon.tsx`): the bare Lucide icon in one neutral ink (`text-slate-500`, stroke 1.6). No tile, ring, circle or background behind it. The founder has rejected boxed icons twice, and rejected rainbow icons in Dec 2026 ("they make it look cheap").
  - Sizes: `md` (22px in a 28px slot) for card and list rows, `sm` (18px) for compact rows, `lg` (24px). The fixed slot keeps row text aligned.
  - The icon's shape says what kind of thing it is; colour does not. Only two tones keep a colour: `teal` for Junto's own actions (AI, uploads, getting paid) and `amber` for a to-do that needs the user. Every other tone (`sky`, `violet`, …) renders in the neutral ink, so old call sites stay valid.
  - Expense categories carry a `tone` and a spending-bar `color` in `src/lib/expenseCategories.ts` ("Other" uses a receipt icon, not "…", which reads as a menu); booking types use `bookingTone()`.
  - A count badge sits on the icon's top-right corner (`ring-2 ring-card`).
  - Empty states use the same idea at `h-10 w-10` with stroke 1.5, in teal, above the title. Never a tinted square, gradient tile or circle behind an icon; an icon that was white on a coloured tile takes that tile's colour.
- **Feedback:** on phones, "Send feedback" lives on More (and error toasts offer "Send to support"). The floating side tab is desktop-only, because on phones it covered content on every screen.
- **Toolbars:** one primary button, then at most one grouped control (e.g. filter and search in one pill). More options go in a sheet behind the primary button, not in a row of small icons.
- **"⋯" menus on phones** open as a sheet from the bottom (`Drawer`), never a dropdown: dropdowns and their submenus get cut off at the screen edge on small phones. A choice that would be a submenu becomes a second view inside the sheet (see the booking card). Dropdowns are fine on desktop. Show the "⋯" button only when the person has at least one action in it: an empty menu shows as a thin white line (the booking card once did this for members looking at someone else's booking with no file).
- **Lists of dated things** (bookings): the next one first, then later ones, then undated; finished ones under a "Past" toggle, most recent first (`orderBookings` in `src/lib/bookingOrder.ts`).
- **iPhone status bar (iOS 26):** screens run edge to edge, top to bottom, like a native app. The status bar (behind the clock) always has the colour of what is at the top of the screen. Code: `src/lib/statusBar.ts`.
  - iOS keeps the status-bar style an app was installed with, so there are two kinds of install. **Older installs** (`black-translucent`) draw the page under the clock. iOS lays a soft gradient in the page's `theme-color` over the top ~100pt: about 60% at the top, 40% at the bottom of the clock, gone ~38pt lower. It also picks the clock colour (white or black) from `theme-color`. **Newer installs** (`default`, set in index.html) start the page below the clock. iOS paints the bar solid in the colour of the fixed, full-width box it finds at the page's top edge: AppLayout's invisible `.status-bar-probe`.
  - The one rule: **behind the clock, and ~60% of its height below it, there is only ever one flat colour, and it is the status bar's colour.** iOS's gradient is then invisible. Any other colour there shows as a band. The teal band over white pages, and the darker band over the lighter middle of the teal header, were both this.
  - `AppLayout` sets `theme-color` and the probe from the header behind the clock (`useStatusBarHeader(color)`), or else the route's colour (`statusBarColorFor()`): page grey, white on trip sections, gray-50 on the trip builder. Never paint a colour behind the clock that differs from it.
  - **Nothing is pinned to the top of the screen on phones (founder's call, Dec 2026).** Headers scroll away with the page, and scrolled content runs up under iOS's own status bar. No sticky or fixed bar appears on scroll: the founder rejected every version of one.
  - **Confirmed cause of the top-of-screen gradient (Dec 2026):** since iOS 26.1, installs made with `black-translucent` get a blur and gradient that iOS itself draws over the top of the page. No CSS removes it: Apple's answer on WebKit bug 317153 is to drop that style, and many PWAs did the same. We switched to `default` on 5 Dec, but iOS keeps the style an app was installed with, so the fix for an older install is to delete the Home Screen icon and add Junto again. Never go back to `black-translucent`. Judge top-of-screen changes on a real phone; the harness only approximates iOS.
  - **Main tabs** (`TabHeroHeader`): the teal header with the JUNTO wordmark and avatar at its top. Its own top is flat `STATUS_BAR_TEAL`; the lighter teal and cyan glow sit in the lower half only.
  - **Trip home:** the full-width photo, with a soft shade at its top for the buttons (it scrolls with the photo). It stretches when pulled down and moves slower than the page (`useHeroScroll`).
  - **Trip sections:** the white header with the back link scrolls away. **Screens without a header** (Profile, New trip) start with `PageTopBar`: room for the clock and an optional back button, scrolling with the page.
  - In-page headers leave `var(--safe-top)` at the top (the clock's height in older installs, 0 in newer ones), not `env(safe-area-inset-top)`. Full-screen overlays (`fixed inset-0`) keep `env()`.
  - Older installs on iOS 26 report a viewport short by the clock's height, which left a strip at the bottom (WebKit bug 301108). `html { min-height: min(100lvh, calc(100% + env(safe-area-inset-top))) }` in standalone mode makes the page at least as tall as the screen, and iOS then gives it the full screen.
  - Don't leave a transform on a page wrapper after an animation (`animation-fill-mode: both` with a `translate`): the wrapper then becomes the box `position: fixed` bars inside it cover. Use `backwards`.
  - Check with `node scripts/ui-harness/status-bar.cjs`. It renders the top of every main screen for both kinds of install and four phone sizes, at the top, part way down and further down, with a model of iOS's gradient and clock. It fails on a band behind the clock at the top of a screen. The model is an approximation: confirm on a real iPhone.
- **Loading:** skeletons, not spinners. Lists that refetch use `placeholderData: keepPreviousData` (see CLAUDE.md).
- **Offline and pending sync:**
  - A row that only exists on the phone starts its subtitle with `CloudOff` + "Waiting to sync ·" (`text-foreground/70`). While sending: `RefreshCw` (`motion-safe:animate-spin`) + "Syncing ·". Refused: `CircleAlert` + "Couldn't sync ·" in `text-amber-600`.
  - Totals that include pending items say so in one line next to the number ("Includes 2 expenses not synced yet").
  - Screen-level status goes in one neutral card at the top (`rounded-xl border-border bg-card`, muted icon), not an amber banner. Offline: "You can still add expenses. They save on your phone and sync when you're back online." The app-wide dark bar above already says "You're offline", so cards don't repeat it.
  - Forms that still work offline say so above the CTA ("No signal. It saves on your phone and syncs later.") instead of disabling the button.
- **Toasts:** use `sonner` (the only toast system; the old Radix toaster was removed). Keep them short and past tense on success ("Payment details saved"). On error, say what failed and what to do ("Couldn't save. Please try again.").

## Motion

| Kind | Timing | Easing | Use |
| --- | --- | --- | --- |
| Entrance | 400ms | `cubic-bezier(0.16, 1, 0.3, 1)` | Things appearing |
| State change | 250ms | `cubic-bezier(0.4, 0, 0.2, 1)` | Hover, toggle, color |
| Micro | 150ms | `cubic-bezier(0.4, 0, 0.6, 1)` | Press (`active:scale-[0.98]` or `active:opacity-80`) |

- Animations must stay inside the element they belong to. For example, the receipt scan laser is clipped to the photo with `overflow-hidden`.
- Push a screen: `.animate-slide-in` (28px from the right, 320ms, `cubic-bezier(0.32, 0.72, 0, 1)`, iOS's ease-out). Opening a row (expense, booking): `.rx-reveal` (6px drop-in, 280ms).
- Things arriving use `--ease-arrive` (`cubic-bezier(0.22, 1, 0.36, 1)`), filled `backwards` only:
  - Switching tabs: the content below the tab header rises in, block by block (`.page-in` on AppLayout's outlet). The header stays put.
  - Opening a trip: the photo settles in from a slight zoom (`.hero-settle`), the title rises just after it (`.hero-title-in`), then the trip's blocks rise in one after another (`.stagger-in`).
  - The tab header's light drifts slowly along its bottom (`.tab-hero-glow`, 16s).
  - Scroll-linked: the trip photo moves at 60% of the page's speed and stretches when pulled down.
- Opening the app: if it takes more than ~350ms, the opening animation shows. It is the Home Screen icon, breathing, with a light sweeping across it, and a slim progress line (`#boot-splash` in index.html, `src/lib/bootSplash.ts`). `AppLoader` shows the same animation for later full-screen loads, so a slow start is one continuous animation, never a spinner after it.
- Press feedback instead of iOS's grey tap flash (turned off globally): buttons `active:scale-[0.97]` (in `buttonVariants`), cards `active:scale-[0.98]`, list rows a background tint. Bottom nav icons dip to 90% on press; the active tab is just teal with a slightly heavier stroke, no circle behind it.
- Respect `prefers-reduced-motion` for anything that loops. `.rx-*`, `.animate-slide-in`, `.page-in`, `.stagger-in`, the hero animations, the header glow and the opening animation's loops are off there, and press scales use `motion-reduce:`.

## Checking your work

- Screenshot every UI change at iPhone SE (375×667), a 6.1" phone (iPhone 16, 393) and a Pro Max (440) using `scripts/ui-harness/`. `PHONE_SIZES` in `harness.cjs` lists every current iPhone width.
- Check long names, 7-digit amounts and the empty state.
- If a screen needs more than one primary button, or a colored banner to explain itself, simplify the screen.
