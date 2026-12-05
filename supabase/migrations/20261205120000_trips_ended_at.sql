-- Let a group mark a trip as ended explicitly ("End trip"), instead of only
-- inferring it from the end date. Reversible: "Reopen trip" clears it.
--
-- A trip is ended when ended_at is set OR its end date is before today.
-- Ending a trip early also moves tentative_end_date to that day (client side),
-- so the date range stays truthful.
--
-- No new RLS: trips_update already lets members update their trip; the UI
-- offers End/Reopen to owners and admins only.
-- Idempotent.

alter table public.trips add column if not exists ended_at timestamptz;

comment on column public.trips.ended_at is
  'When the group marked the trip as ended (null = not explicitly ended; end date still applies).';
