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
| Category hues | sky, violet, orange, pink, indigo, emerald, amber, rose, slate | Only in icon tiles and the spending bar. One hue per kind of thing (see Icon tiles) |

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
- **Depth:** borders over shadows. A card is `rounded-2xl border border-border bg-card`.
- **Lists:** one bordered container with `divide-y`, not a separate card per row.

## Components and patterns

- **Overlays:**
  - Use a **Drawer** (vaul, `@/components/ui/drawer`) on mobile for forms and actions.
  - Use a Dialog only for short confirmations.
  - Drawers use `max-h-[94dvh]` with an inner `overflow-y-auto`. The CTA goes in a sticky footer with `pb-[calc(env(safe-area-inset-bottom)+1rem)]`.
- **Chips:**
  - Single choice uses `role="radio"`. An active chip has a teal fill or ring, and an inactive one is outline.
  - Person chips are `h-10` with an `h-7` avatar, and the name sits in a `leading-none` span so it centres vertically.
- **Segmented control:** a full-width row with `role="tablist"`. Buttons use `flex-auto whitespace-nowrap` so it never overflows at 320–375px.
- **Editing an expense:** "Edit" opens the same form used to add it, pre-filled, including who is in the split ("Everyone" / "Only me" / "Only Sam" chips) and the split mode. Opening it never saves anything. Only receipt expenses with line items are edited in place on the card, because their claims live there. The card's split label reads "Only Sam", "Equal" or "Custom amounts".
- **Summary box:** a short sentence that says what happens, e.g. "Sam owes you 420 AED". Use it instead of warning banners.
- **Icons:** Lucide only, at `h-3.5 w-3.5` inline and `h-4 w-4` in buttons. A row's leading icon is an icon tile.
- **Icon tiles** (`IconTile` in `src/components/ui/IconTile.tsx`): a Lucide icon on a soft, tinted rounded square (`rounded-xl`, 50-tint fill, faint inset ring, 600 icon). Never a grey outlined circle.
  - Sizes: `md` (40px) for card and list rows, `sm` (32px) for compact rows, `lg` (44px) for heroes.
  - The hue says what kind of thing it is, the same everywhere: flights and transport **sky**, stays **violet**, food **orange**, activities **pink**, shopping **indigo**, visa and entry **emerald**, insurance **rose**, payments and to-dos **amber**, Junto actions (AI, uploads, getting paid) **teal**, anything else **slate**.
  - Expense categories carry their `tone` and matching `color` in `src/lib/expenseCategories.ts`; booking types use `bookingTone()`. The spending bar uses the same colours as the tiles.
  - A count badge sits on the tile's top-right corner (`ring-2 ring-card`).
- **Toolbars:** one primary button, then at most one grouped control (e.g. filter and search in one pill). More options go in a sheet behind the primary button, not in a row of small icons.
- **iPhone status bar:** the app uses the normal status bar (`apple-mobile-web-app-status-bar-style` = `default`), so pages are laid out below the clock and `env(safe-area-inset-top)` is 0 in new home-screen installs. `src/lib/statusBar.ts` matches the bar to the top of each screen (body background + `theme-color`). Don't go back to `black-translucent`: on iOS 26 it adds a blur over the top of the page that CSS can't remove. Keep `env(safe-area-inset-top)` paddings, since older installs still draw under the clock.
- **Loading:** skeletons, not spinners. Lists that refetch use `placeholderData: keepPreviousData` (see CLAUDE.md).
- **Offline and pending sync:**
  - A row that only exists on the phone starts its subtitle with `CloudOff` + "Waiting to sync ·" (`text-foreground/70`). While sending: `RefreshCw` (`motion-safe:animate-spin`) + "Syncing ·". Refused: `CircleAlert` + "Couldn't sync ·" in `text-amber-600`.
  - Totals that include pending items say so in one line next to the number ("Includes 2 expenses not synced yet").
  - Screen-level status goes in one neutral card at the top (`rounded-xl border-border bg-card`, muted icon), not an amber banner. Offline: "You can still add expenses. They save on your phone and sync when you're back online." The app-wide dark bar above already says "You're offline", so cards don't repeat it.
  - Forms that still work offline say so above the CTA ("No signal. It saves on your phone and syncs later.") instead of disabling the button.
- **Toasts:** use `sonner`. Keep them short and past tense on success ("Payment details saved"). On error, say what failed and what to do ("Couldn't save. Please try again.").

## Motion

| Kind | Timing | Easing | Use |
| --- | --- | --- | --- |
| Entrance | 400ms | `cubic-bezier(0.16, 1, 0.3, 1)` | Things appearing |
| State change | 250ms | `cubic-bezier(0.4, 0, 0.2, 1)` | Hover, toggle, color |
| Micro | 150ms | `cubic-bezier(0.4, 0, 0.6, 1)` | Press (`active:scale-[0.98]` or `active:opacity-80`) |

- Animations must stay inside the element they belong to. For example, the receipt scan laser is clipped to the photo with `overflow-hidden`.
- Respect `prefers-reduced-motion` for anything that loops.

## Checking your work

- Screenshot every UI change at iPhone SE (375×667), a 6.1" phone (iPhone 16, 393) and a Pro Max (440) using `scripts/ui-harness/`. `PHONE_SIZES` in `harness.cjs` lists every current iPhone width.
- Check long names, 7-digit amounts and the empty state.
- If a screen needs more than one primary button, or a colored banner to explain itself, simplify the screen.
