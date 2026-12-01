-- Freeze every expense at the exchange rate of its own date.
--
-- Before: expenses snapshotted only leg 1 (currency -> EUR); leg 2
-- (EUR -> trip settlement currency) used today's rate, so balances of past
-- (even settled) trips moved every time exchange_rate_cache refreshed.
--
-- After:
--   * fx_daily_rates keeps one EUR-based rate per currency per day. It is
--     backfilled from ECB history and appended automatically whenever the
--     daily refresh job writes the EUR row of exchange_rate_cache.
--   * expenses.fx_rate (leg 1) and expenses.settle_rate / settle_currency
--     (leg 2) are stamped by trigger from the rate of the expense's date:
--     least(incurred_on, created date) — a rate can't be known in advance,
--     so pre-paid future-dated expenses use the day they were logged.
--   * Changing a trip's settlement currency re-stamps its expenses using
--     each expense's own date, so history stays historical.
--
-- Idempotent: safe to re-run.

-- 1. Daily rate history ------------------------------------------------------
create table if not exists public.fx_daily_rates (
  rate_date date not null,
  currency text not null,
  per_eur numeric not null check (per_eur > 0), -- 1 EUR = per_eur <currency>
  source text not null default 'cache',
  primary key (rate_date, currency)
);

alter table public.fx_daily_rates enable row level security;

drop policy if exists "fx_daily_rates readable by signed-in users" on public.fx_daily_rates;
create policy "fx_daily_rates readable by signed-in users"
  on public.fx_daily_rates for select
  to authenticated
  using (true);
-- No insert/update/delete policies: written only by the trigger below
-- (security definer) and by service-role backfills.

-- 2. Append today's rates whenever the EUR cache row is refreshed -----------
create or replace function public.fx_record_daily_rates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    if new.base_currency = 'EUR' and jsonb_typeof(new.rates) = 'object' then
      insert into public.fx_daily_rates (rate_date, currency, per_eur, source)
      select (coalesce(new.fetched_at, now()) at time zone 'utc')::date, upper(r.key), r.value::numeric, 'cache'
      from jsonb_each_text(new.rates) as r(key, value)
      where r.value ~ '^[0-9.]+$' and r.value::numeric > 0
      on conflict (rate_date, currency) do update
        set per_eur = excluded.per_eur, source = excluded.source
        where public.fx_daily_rates.source = 'cache';
    end if;
  exception when others then
    raise log 'fx_record_daily_rates failed: %', sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists trg_fx_record_daily_rates on public.exchange_rate_cache;
create trigger trg_fx_record_daily_rates
  after insert or update on public.exchange_rate_cache
  for each row execute function public.fx_record_daily_rates();

-- 3. Rate lookup: latest known rate on or before a date ---------------------
create or replace function public.fx_per_eur(p_currency text, p_date date)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when upper(p_currency) = 'EUR' then 1::numeric
    else coalesce(
      (select per_eur from public.fx_daily_rates
        where currency = upper(p_currency) and rate_date <= p_date and rate_date >= p_date - 10
        order by rate_date desc limit 1),
      -- Older than history (or a gap): earliest known rate after the date,
      -- then today's cache as a last resort.
      (select per_eur from public.fx_daily_rates
        where currency = upper(p_currency) and rate_date > p_date
        order by rate_date asc limit 1),
      (select (rates ->> upper(p_currency))::numeric from public.exchange_rate_cache
        where base_currency = 'EUR')
    )
  end;
$$;

-- 4. Leg-2 snapshot columns --------------------------------------------------
alter table public.expenses add column if not exists settle_rate numeric;
alter table public.expenses add column if not exists settle_currency text;

comment on column public.expenses.fx_rate is
  'Frozen leg 1: 1 fx_base (EUR) = fx_rate <currency>, at the expense rate date.';
comment on column public.expenses.settle_rate is
  'Frozen leg 2: 1 fx_base (EUR) = settle_rate <settle_currency>, at the expense rate date.';

-- 5. Stamp rates on insert / when currency or date changes -------------------
create or replace function public.expenses_stamp_fx()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date;
  v_settle text;
  v_leg1 numeric;
  v_leg2 numeric;
begin
  begin
    if tg_op = 'UPDATE'
       and new.currency is not distinct from old.currency
       and new.incurred_on is not distinct from old.incurred_on
       and old.settle_rate is not null then
      return new;
    end if;

    v_date := least(
      coalesce(new.incurred_on, (now() at time zone 'utc')::date),
      coalesce((new.created_at at time zone 'utc')::date, (now() at time zone 'utc')::date)
    );
    select settlement_currency into v_settle from public.trips where id = new.trip_id;

    v_leg1 := public.fx_per_eur(new.currency, v_date);
    if v_leg1 is not null and v_leg1 > 0 then
      new.fx_rate := v_leg1;
      new.fx_base := 'EUR';
    end if;

    if v_settle is not null then
      v_leg2 := public.fx_per_eur(v_settle, v_date);
      if v_leg2 is not null and v_leg2 > 0 then
        new.settle_rate := v_leg2;
        new.settle_currency := upper(v_settle);
      end if;
    end if;
  exception when others then
    raise log 'expenses_stamp_fx failed for expense %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists trg_expenses_stamp_fx on public.expenses;
create trigger trg_expenses_stamp_fx
  before insert or update on public.expenses
  for each row execute function public.expenses_stamp_fx();

-- 6. Settlement currency change: re-stamp leg 2 at each expense's own date --
create or replace function public.trips_restamp_settle_rate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    if new.settlement_currency is distinct from old.settlement_currency then
      update public.expenses e
        set settle_currency = upper(new.settlement_currency),
            settle_rate = public.fx_per_eur(
              new.settlement_currency,
              least(e.incurred_on, (e.created_at at time zone 'utc')::date))
        where e.trip_id = new.id;
    end if;
  exception when others then
    raise log 'trips_restamp_settle_rate failed for trip %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists trg_trips_restamp_settle_rate on public.trips;
create trigger trg_trips_restamp_settle_rate
  after update of settlement_currency on public.trips
  for each row execute function public.trips_restamp_settle_rate();

-- 7. One-off backfill (applied 2026-12-01, before trg_expenses_stamp_fx was
--    created so stored leg-1 rates were NOT restated).
--    Leg 2 for expenses dated on/before a trip's latest settlement uses the
--    settlement-day rate, which reproduces the balances the group actually
--    settled on; all other expenses use their own rate date.
--
-- with last_settle as (select trip_id, max(incurred_on) d from expenses
--                      where category = 'settlement' group by trip_id)
-- update public.expenses e
-- set settle_currency = upper(t.settlement_currency),
--     settle_rate = public.fx_per_eur(t.settlement_currency,
--       case when ls.d is not null and least(e.incurred_on, e.created_at::date) <= ls.d
--            then ls.d else least(e.incurred_on, e.created_at::date) end)
-- from public.trips t left join last_settle ls on ls.trip_id = t.id
-- where t.id = e.trip_id;
--
-- update public.expenses set fx_rate = 1, fx_base = 'EUR'
--   where fx_rate is null and currency = 'EUR';
-- update public.expenses set category = 'food' where category = 'food & drink';
--
-- drop trigger if exists trg_expenses_stamp_fx on public.expenses;
-- create trigger trg_expenses_stamp_fx before insert or update on public.expenses
--   for each row execute function public.expenses_stamp_fx();
