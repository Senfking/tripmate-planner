# JUNTO — Claude Code Instructions

## Start here
- **Product context, strategy and the build queue: `docs/PRODUCT.md`.** Read it before feature work. Junto is expense-first: capture, then split, then settle, then pay. `ROADMAP.md` is a list of longer-term ideas, and its AI Copilot and Save-from-social sections are parked.
- **Look and feel: `docs/DESIGN.md`.** Read it before any UI work.
- **Keep both docs current.** When a product decision is made or a build-queue item ships, update `docs/PRODUCT.md` in the same PR. When a UI convention changes, update `docs/DESIGN.md`.
- The founder is non-technical. Explain outcomes in plain language, recommend one option instead of listing many, and push back on weak ideas.

## Stack
- Frontend: React 18, Vite, TypeScript, Tailwind CSS
- Backend: Supabase (PostgreSQL, Auth, Realtime, Storage, Edge Functions in Deno)
- Routing: React Router v6
- State: React Context + Supabase Realtime subscriptions
- Icons: Lucide React only. Never mix icon libraries.
- Supabase project ref: dwtbqomfleihcvkfoopm

## Hard Rules

### Routing
- Every route component must independently fetch its data. Never assume parent components have loaded state.
- Use useParams() to extract tripId and query Supabase directly.
- Wrap major route components in Error Boundaries with user-friendly fallback UI.

### Supabase
- All database triggers must use BEGIN...EXCEPTION WHEN OTHERS THEN RAISE LOG to prevent cascading failures.
- Every new table requires RLS policies defined in the migration file.
- pg_net http_post requires positional parameters and jsonb body type. Named parameters and text body type fail silently.
- Use Supabase Realtime subscriptions for collaborative features.
- Edge Functions deploy through Lovable. The backend is Lovable Cloud (Lovable-managed Supabase): there is no Supabase Dashboard access, so secrets are added through Lovable (ask the Lovable agent to "add a secret" to get the secure form).

### UI/UX
- Destructive actions: red color, trash-2 icon, confirmation dialog.
- Edit actions: pencil icon, neutral color, opens modal with pre-filled form.
- Loading: skeleton components, not spinners.
- Empty states: every list/table must have a designed empty state with a CTA.
- All modals scrollable and usable at 375px viewport width.

### AI Features
- All LLM calls go through `supabase/functions/_shared/aiGateway.ts`: `anthropicCompatFetch` (Anthropic-shaped bodies) or `chatCompletionsFetch` (OpenAI-shaped bodies). It routes to Claude when `ANTHROPIC_API_KEY` is set (legacy haiku IDs -> `claude-haiku-5-5`, sonnet/opus -> `claude-sonnet-5-5`) and falls back to the Lovable AI Gateway on any Claude failure. Never call `api.anthropic.com` or the Lovable gateway with raw `fetch`. Don't rely on `temperature` — current Claude models reject it, so the router drops it.
- System prompts stored as constants, not inline strings.
- All LLM responses validated against a schema before use.
- Wrap all AI calls in try/catch with user-facing toast errors.
- Never trust LLM to generate factual data (venue names, locations). Use external APIs as source of truth, LLM for ranking/enrichment only.

### Dates
- Store as ISO 8601 strings in UTC.
- Use date-fns for manipulation and formatting.
- Never use "today + N days" as fallback for trip dates.
- A trip is over when `trips.ended_at` is set ("End trip", reversible) or its end date has passed. Use `isTripEnded()` / `canEndTrip()` and the mutations in `src/hooks/useTripLifecycle.ts`; don't re-derive it from dates alone.

### Known Pitfalls
- exchange_rate_cache only has EUR/USD/GBP bases. Cross-calculation needed for other currencies (use EUR as intermediary).
- REPLICA IDENTITY FULL required on tables that need realtime DELETE events.
- The /admin route 404s on Lovable hosting, use /app/admin instead.
- Supabase `TOKEN_REFRESHED` fires on every tab focus. Auth handlers must compare `user.id` before calling `setUser`/`setSession`, or downstream consumers will unmount/remount with empty data.
- Never call `queryClient.invalidateQueries()` without a filter on `TOKEN_REFRESHED` — it flushes every cache entry and forces skeleton flashes across the app. Reserve full invalidation for `SIGNED_IN`.
- React Query list queries that users see after tab switches should set `placeholderData: keepPreviousData` so transient state resets don't flash skeletons over loaded data.
- A React Query key must always map to the same data shape. `["trip", tripId]` is shared by TripSection, TripHome, AdminTab, ExpensesTab, TripOnboarding and useTripBuilderDefaults — every one must `select("*")`. A narrower select under a shared key overwrites the cache with a partial row (no `id`), which once broke adding expenses ("trip context is missing"). Tabs inside TripSection take `tripId` from `useParams`, not `trip.id`.
- `npm run build` runs `prebuild`, which regenerates `public/sitemap.xml` from the live `trip_templates` table. In a sandbox without network access to Supabase it drops every template URL. Don't commit that diff: `git checkout -- public/sitemap.xml`. The production build regenerates it.
- React Query pauses fetches and mutations while offline (default `networkMode: "online"`). `qc.fetchQuery` then waits for the connection, so an offline flow that awaits it hangs: read the cache with `getQueryData` first. A mutation that must run offline needs `networkMode: "always"`.
- New expenses go through the outbox (`src/lib/expenseOutbox.ts`, mounted by `ExpenseOutboxSync` in `App.tsx`). The expense id is generated on the phone and is the idempotency key: a repeated insert answers 23505, which means "already saved". Don't add another insert path for new expenses; call `addExpense` from `useExpenses`.
- iPhone top of screen: **nothing is pinned to the top on phones.** No sticky or fixed bar appears when scrolling; headers scroll away and content runs up under iOS's own status bar (the founder's explicit call). Headers that reach the top use `useStatusBarHeader`; screens without a header start with `PageTopBar`. Installs made before 5 Dec 2026 (`black-translucent`) get a gradient that iOS draws over the top of the page and no code can remove (iOS 26.1+, WebKit bug 317153). The fix is re-adding the app to the Home Screen. Never switch back to `black-translucent`. Use `var(--safe-top)` instead of `env(safe-area-inset-top)` for in-page headers. Check with `scripts/ui-harness/status-bar.cjs`. See "iPhone status bar" in `docs/DESIGN.md`.
- Signing out goes through `signOut` from `AuthContext`, then a full reload (`window.location.replace("/ref")`). `supabase.auth.signOut()` keeps the stored session when its server call fails (a deleted account, no signal), and the next launch signs the person back in, so `signOut` also removes it with `clearLocalAuth()` (`src/lib/authStorage.ts`).
- queryFn results must be JSON-serializable. No `Date`, `Set`, `Map`, or other non-JSON-safe types — they break the localStorage persister. Use ISO strings or epoch milliseconds for timestamps.

### Known Architecture Issues

5. Service Worker cache/fetch interception was too broad — intercepted all same-host requests, not just storage signed URLs. Caused iOS Safari "Load failed" errors and dropped Authorization headers on cross-origin re-fetches. When adding SW fetch handling, the host check must distinguish Supabase Storage from REST/Auth/Functions (they share a host).

6. Browser tab backgrounding throttles setInterval, starving Supabase's autoRefreshToken timer. JWTs drift past expiry; next request fails RLS with auth.uid() = NULL. Fixed by calling ensureFreshSession() on AuthContext init. Any new client-side data mutation should pre-flight ensureFreshSession() and retry once on auth/RLS failure via forceRefreshSession().

7. Supabase JS v2.100+ emits SIGNED_IN on tab return (internal auto-refresh re-auths), not just on actual login. Responding to SIGNED_IN with queryClient.invalidateQueries() causes a refetch storm that cascades through the component tree, resetting local form state. Always gate SIGNED_IN handlers on actual userId change (prevUserId !== newUserId) — spurious re-emissions should be no-ops.

8. Postgres error code 42501 is NOT uniquely an auth error. Any RLS violation — including policy checks with NULL or wrong foreign keys — surfaces as 42501. Error classifiers must use auth-specific signals (401/403/PGRST301/"jwt expired" message), not just the Postgres code, or data errors get misreported as session expiry.

9. When debugging intermittent Supabase mutation failures, inspect the request payload first. Missing or null foreign keys in the body produce RLS failures that look identical to auth failures. The payload is ground truth; error messages often lie about the cause.

10. React Query's keepPreviousData makes state races invisible in the UI. A component can render with stale props while underlying queries are briefly broken. Useful for UX but dangerous for debugging — always verify prop freshness at mutation time, not just query data freshness.

11. Fixing over-eager cache invalidation (PR #173) exposed a pre-existing bug: mutations with invalidateQueries alone don't update UI immediately when combined with keepPreviousData — the old data stays visible during the background refetch round-trip. Mutations that modify lists must use setQueryData for synchronous cache updates in onSuccess, then follow with invalidateQueries to confirm from server. The pattern applies to delete, update, and any mutation that changes list membership. Reference implementations: `addExpense`, `updateExpense`, and `deleteExpense` in `src/hooks/useExpenses.ts` all follow this pattern — copy from there when adding new list mutations.

### Observability (Sentry)
- Frontend errors are reported via `@sentry/react`, initialized in `src/main.tsx` before React renders.
- DSN read from `VITE_SENTRY_DSN`. If unset, Sentry is a no-op — keeps dev/local out of the project.
- `environment` is `import.meta.env.MODE`; `release` is the build-time `__BUILD_TS__`. `tracesSampleRate: 0.1`. Replay and Profiling are intentionally disabled.
- Capture sites: `ErrorBoundary.componentDidCatch`, `BuilderErrorBoundary` (TripDashboard), `BuilderBoundary` (ItineraryTab), `safeQuery.logSupabaseFailure`, and `App.tsx` `MutationCache.onError`. Each event is tagged with `route`, `display_mode`, `online`, and `user_id` (when available).
- Filtered out: offline failures and 401/403 responses. These are handled by the retry/auth flow and would be noise. Form validation errors don't reach these paths. Also dropped in `beforeSend`: Supabase Auth's `Lock 'lock:sb-...-auth-token' was released because another request stole it` — fires whenever a second tab takes the token-refresh mutex, expected library behavior, not a real error.
- All Sentry calls go through helpers in `src/lib/sentry.ts` — don't call `Sentry.captureException` directly so tagging stays consistent.
- **Sourcemaps**: `vite.config.ts` sets `build.sourcemap: "hidden"` (emits `.map` files but no `sourceMappingURL` comment, so browsers don't auto-load source on the public site). `@sentry/vite-plugin` uploads them at build time, gated on `SENTRY_AUTH_TOKEN` — when the token is unset (local/dev/PR builds) the plugin is skipped and the build still succeeds. Org/project hardcoded as `junto-0n` / `junto`; release tied to `__BUILD_TS__`.
- **`SENTRY_AUTH_TOKEN` setup** (Lovable Secrets UI, not `.env` — it's a build-time secret, not a `VITE_` var):
  - Create a Sentry [user auth token or internal integration token](https://docs.sentry.io/account/auth-tokens/).
  - Required scopes per Sentry's plugin docs: `project:releases` (create release + upload artifacts) and `project:write` (associate commits to release). `org:read` is also required for organisation lookup.
  - Add the token to Lovable's Secrets UI as `SENTRY_AUTH_TOKEN`. Do **not** add it to `.env` (would leak in the client bundle if anyone accidentally prefixed it `VITE_`).
  - The next production build picks it up; symbolicated stacks land on Sentry events captured against that build's `__BUILD_TS__` release.

### Env files
- **`VITE_`-prefixed vars go in the tracked `.env`.** Vite inlines them into the client bundle at build time, so they are public anyway. Lovable's hosted builds use the checked-out `.env` — Lovable's Secrets UI does **not** accept `VITE_`-prefixed vars (they're build-time, not runtime). This applies to `VITE_SUPABASE_*`, `VITE_VAPID_PUBLIC_KEY`, `VITE_SENTRY_DSN`, etc. Public-by-design values only — never a service-role key or anything that should stay server-side.
- **Non-`VITE_` secrets go in Lovable's Secrets UI** (or the Supabase Dashboard for Edge Function secrets). Anything server-side: service-role keys, third-party API keys consumed by Edge Functions, webhook signing secrets.
- `.env.local` is gitignored (`.env.*` rule with a `!.env.example` exception) — use it for per-developer overrides only. Mirroring `VITE_SENTRY_DSN` in `.env.local` is fine for local consistency, but the tracked `.env` is the source of truth for builds.
- `.env.example` documents which vars exist; copy to `.env.local` if you want a local override, otherwise the tracked `.env` defaults are picked up automatically.

## Common Commands
- npm run dev — start local dev server
- npm run build — production build
- npm test — unit tests (vitest)
- npx tsc --noEmit -p tsconfig.app.json — typecheck
- npm run lint — eslint. Some older files have known `any` errors; don't add new ones.

## Shipping (Claude Code sessions)
The founder has authorised Claude Code sessions to merge to `main` and publish to junto.pro once checks pass.

**Ship a change**
1. Work on the session branch and open a PR to `main`. The PR body is in plain language: what users will notice.
2. Before merging, run typecheck, lint, `npm test` and `npm run build`. For UI changes, also take screenshots with `scripts/ui-harness/`.
3. Squash-merge with `gh api -X PUT repos/Senfking/tripmate-planner/pulls/<n>/merge -f merge_method=squash`.
   - Re-using a branch after a squash merge causes conflicts.
   - If `origin/main` has nothing that isn't already in the branch, resolve them with `git merge -s ours origin/main`. Check first with `git diff --quiet HEAD origin/main`.
   - Otherwise merge properly.

**Publish**
1. Lovable pulls `main` from GitHub automatically, usually within a few minutes.
2. Confirm the sync with the Lovable MCP `read_file` on a file you changed. Project id: `5a6b448c-9336-4d25-95b4-4b040a20c106`.
3. Call `deploy_project`. Publishing is asynchronous.
4. Poll `https://junto.pro/` until the `/assets/index-*.js` hash changes, then grep the new chunks for a string you added.
5. Users confirm they have the new build on More, which shows "Junto · Version <date, time>".

**Lovable credits**
- `send_message` to the Lovable agent costs the founder credits.
- Use it only for what can't be done from GitHub: Edge Function deploys and adding secrets.
- Batch everything into one message.
- Frontend code and migrations go through GitHub.

**Database changes**
1. Write an idempotent migration in `supabase/migrations/` (`if not exists`, `drop policy if exists`), including RLS.
2. Apply it to the live database with the Lovable MCP `query_database`.
3. Verify the columns, policies and grants.
4. Update `src/integrations/supabase/types.ts` by hand.

## UI checks without real accounts
- `scripts/ui-harness/` opens the app on the local vite dev server as a fake signed-in user, with the Supabase REST calls answered from fixtures.
- Use it to screenshot and click through UI changes at phone sizes before shipping. See its README.

## Package Manager
- **npm** is the canonical package manager. `package-lock.json` is the source of truth.
- `bun.lock` / `bun.lockb` are gitignored — do not commit them. If you ran `bun install` locally, that's fine for speed, but Lovable's build uses `npm ci` against `package-lock.json`. Mixing the two has caused dependency drift in the past.

## Diagnosis First
Always diagnose before fixing. Read the relevant code, understand the current state, then propose changes. Don't assume the build doc or any external description reflects the current codebase accurately.

## Resolved Bugs

### Expenses page loading skeleton on browser tab switch
Symptom: Returning to the app tab caused ExpensesTab (and similar React Query screens) to flash skeleton loaders over already-loaded data.

Root cause (two interacting issues, both fixes required):
1. `src/contexts/AuthContext.tsx` (primary): On tab focus, Supabase fires `TOKEN_REFRESHED`. The handler unconditionally called `setUser(newSession.user)` and `setSession(newSession)` with new object references even when `user.id` was unchanged, re-rendering the entire tree. It also called `queryClient.invalidateQueries()` with no filter, flushing every cache entry. The combination caused ExpensesTab to unmount/remount mid-refetch.
2. `src/hooks/useExpenses.ts` (secondary): Without `placeholderData: keepPreviousData`, any brief query state reset flashed skeletons.

Fix:
- `AuthContext.tsx`: compare `user.id` before updating references; skip `fetchProfile` for same user on token refresh; remove `queryClient.invalidateQueries()` on `TOKEN_REFRESHED` (keep on `SIGNED_IN` only).
- `useExpenses.ts`: add `placeholderData: keepPreviousData` to all three queries.
- `src/main.tsx`: no immediate reload on service-worker `controllerchange` once the user has tapped or typed (it reset forms). Since Dec 2026: check for a new SW on resume (at most every 5 min) and, once a new worker has taken control, reload on the next return to the app (`visibilitychange` → visible). If the new worker takes control before the first tap or key press (just after opening), reload straight away. iOS standalone PWAs resume from memory, so without this users kept running old builds.

Key lesson: Never guess at React Query loading-state bugs. Diagnose the full rendering chain from route to component — the cause was in AuthContext, not in the expenses code.
