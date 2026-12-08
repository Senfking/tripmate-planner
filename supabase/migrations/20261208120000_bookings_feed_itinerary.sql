-- Bookings feed the itinerary automatically.
--
-- Every booking with dates (flight, hotel, activity, transport) keeps its own
-- itinerary items in step: a flight becomes "Flight Dubai → Bangkok" on the
-- flight date with its times, a hotel becomes a check-in and a check-out, an
-- activity lands on its day. Editing the booking moves the items, making it
-- private or deleting it removes them. The database does this, so it works
-- for every way a booking is created: upload + AI extraction, manual entry,
-- a scanned ticket in Expenses.
--
-- Idempotent: safe to run more than once.

-- 1. Which booking an itinerary item came from, and which part of it.
alter table public.itinerary_items
  add column if not exists source_attachment_id uuid
    references public.attachments(id) on delete cascade,
  add column if not exists source_slot text;

create unique index if not exists itinerary_items_source_slot_uidx
  on public.itinerary_items (source_attachment_id, source_slot)
  where source_attachment_id is not null;

-- 2. Lenient parsers for the dates and times found in extracted bookings.
--    Seen in production: "2026-11-30", "Mon, Dec 8, 2025",
--    "2026-07-19T21:30:00+01:00", "19:25", "00:50 +1 day".
create or replace function public.booking_parse_date(_v text)
returns date
language plpgsql
stable
set search_path = public
as $$
declare
  s text := btrim(coalesce(_v, ''));
  d date;
begin
  if s = '' then
    return null;
  end if;
  if s ~ '^\d{4}-\d{2}-\d{2}' then
    begin
      d := substr(s, 1, 10)::date;
    exception when others then
      return null;
    end;
  elsif s ~ '/' then
    -- 04/05/2026 is 4 May or 5 April depending on the country: don't guess.
    return null;
  elsif s ~ '\d{4}' then
    begin
      d := regexp_replace(s, ',?\s*\d{1,2}:\d{2}.*$', '')::date;
    exception when others then
      return null;
    end;
  else
    return null;
  end if;
  if d < date '2000-01-01' or d > date '2100-01-01' then
    return null;
  end if;
  return d;
end;
$$;

create or replace function public.booking_parse_time(_v text)
returns time
language plpgsql
immutable
set search_path = public
as $$
declare
  s text := btrim(coalesce(_v, ''));
  m text[];
  h int;
  mi int;
begin
  if s = '' then
    return null;
  end if;
  m := regexp_match(s, 'T(\d{2}):(\d{2})');
  if m is null then
    m := regexp_match(s, '(?:^|\D)(\d{1,2}):(\d{2})(?:\D|$)');
  end if;
  if m is null then
    return null;
  end if;
  h := m[1]::int;
  mi := m[2]::int;
  if s ~* '\mpm\M' and h < 12 then
    h := h + 12;
  elsif s ~* '\mam\M' and h = 12 then
    h := 0;
  end if;
  if h > 23 or mi > 59 then
    return null;
  end if;
  return make_time(h, mi, 0);
end;
$$;

-- 3. Rebuild one booking's itinerary items from its booking_data.
--    Items are matched by (source_attachment_id, source_slot), so an edit
--    updates the same row and keeps its comments and RSVPs.
--    _only_within_trip skips bookings dated well outside the trip's dates
--    (used by the backfill, where old bookings are sometimes filed under the
--    wrong trip).
create or replace function public.sync_booking_to_itinerary(
  _attachment_id uuid,
  _only_within_trip boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.attachments%rowtype;
  bd jsonb;
  bt text;
  kind text;
  file_title text;
  extracted text;
  nm text;
  dep text;
  dest text;
  dep_city text;
  dest_city text;
  provider text;
  ref text;
  flight_no text;
  start_d date;
  end_d date;
  ret_d date;
  dep_t time;
  arr_t time;
  end_t time;
  arr_next_day boolean := false;
  trip_s date;
  trip_e date;
  actor uuid;
  desired jsonb := '[]'::jsonb;
  it jsonb;
  t text;
  d date;
  existing_id uuid;
  first_id uuid;
  base_notes text;
  n text;
begin
  select * into a from public.attachments where id = _attachment_id;
  if not found then
    return;
  end if;

  bd := case when jsonb_typeof(a.booking_data) = 'object' then a.booking_data end;
  bt := lower(coalesce(bd->>'booking_type', ''));
  kind := case
    when a.type in ('visa', 'insurance', 'payment') then null
    when a.type in ('flight', 'hotel', 'activity', 'transport') then a.type
    when bt in ('flight', 'hotel', 'activity', 'transport') then bt
    when bt in ('restaurant', 'dining', 'event', 'tour', 'concert', 'show', 'ticket') then 'activity'
    else null
  end;

  if a.is_private or bd is null or kind is null then
    delete from public.itinerary_items where source_attachment_id = a.id;
    return;
  end if;

  -- Display name: the extracted title beats a raw file name.
  file_title := nullif(btrim(coalesce(a.title, '')), '');
  extracted := nullif(btrim(coalesce(bd->>'title', '')), '');
  if extracted is not null and (
    file_title is null
    or file_title ~* '\.(pdf|png|jpe?g|webp|heic|heif)$'
    or file_title ~* '^(booking|ticket|tickets|e-?ticket|confirmation|reservation|receipt|invoice|itinerary)$'
  ) then
    nm := extracted;
  else
    nm := coalesce(file_title, extracted, '');
  end if;
  nm := regexp_replace(nm, '\.(pdf|png|jpe?g|webp|heic|heif)$', '', 'i');
  nm := regexp_replace(nm, '\s*(group\s+)?(hotel\s+)?(booking|reservation)\s+confirmation$', '', 'i');
  provider := nullif(btrim(coalesce(bd->>'provider', '')), '');
  if nm = ''
     or nm ~* '^(img|image|scan|photo|screenshot|pxl|dsc)[_ -]?\d'
     or nm ~* '^[0-9a-f]{8}-[0-9a-f]{4}-'
     or nm ~ '^[A-Z0-9_-]{5,}$' then
    nm := coalesce(provider, nullif(btrim(coalesce(bd->>'destination', '')), ''), 'Booking');
  end if;
  nm := left(nm, 120);

  dep := nullif(btrim(coalesce(bd->>'departure', '')), '');
  dest := nullif(btrim(coalesce(bd->>'destination', '')), '');
  dep_city := nullif(btrim(regexp_replace(coalesce(dep, ''), '\s*\([A-Z]{3}\)\s*$', '')), '');
  dest_city := nullif(btrim(regexp_replace(coalesce(dest, ''), '\s*\([A-Z]{3}\)\s*$', '')), '');
  ref := nullif(btrim(coalesce(bd->>'booking_reference', '')), '');
  flight_no := nullif(btrim(coalesce(bd->>'flight_number', '')), '');
  dep_t := public.booking_parse_time(bd->>'departure_time');
  arr_t := public.booking_parse_time(bd->>'arrival_time');

  if kind in ('flight', 'transport') then
    start_d := coalesce(
      public.booking_parse_date(bd->>'flight_date'),
      public.booking_parse_date(bd->>'check_in'),
      public.booking_parse_date(bd->>'departure_time')
    );
    -- One document with both legs: check_out carries the return date.
    -- Require two clear days so an overnight arrival is never read as a return.
    ret_d := public.booking_parse_date(bd->>'check_out');
    if ret_d is not null and (
      start_d is null
      or ret_d < start_d + 2
      or ret_d > start_d + 365
      or coalesce(bd->>'direction', '') = 'return'
    ) then
      ret_d := null;
    end if;
    arr_next_day := coalesce(bd->>'arrival_time', '') ~ '\+\s*\d'
      or coalesce(public.booking_parse_date(bd->>'arrival_time') > start_d, false);
  else
    start_d := coalesce(
      public.booking_parse_date(bd->>'check_in'),
      public.booking_parse_date(bd->>'flight_date')
    );
    end_d := public.booking_parse_date(bd->>'check_out');
    if end_d is not null and start_d is not null and (end_d < start_d or end_d > start_d + 90) then
      end_d := null;
    end if;
  end if;

  if _only_within_trip then
    select t2.tentative_start_date, t2.tentative_end_date into trip_s, trip_e
      from public.trips t2 where t2.id = a.trip_id;
    if trip_s is not null and coalesce(start_d, end_d) is not null
       and (coalesce(start_d, end_d) < trip_s - 7 or coalesce(start_d, end_d) > coalesce(trip_e, trip_s) + 7) then
      return;
    end if;
  end if;

  if kind in ('flight', 'transport') and start_d is not null then
    t := case
      when dep_city is not null and dest_city is not null
        then case when kind = 'flight' then 'Flight ' else '' end || dep_city || ' → ' || dest_city
      else nm
    end;
    base_notes := nullif(concat_ws(' · ', provider, flight_no, 'Ref ' || ref), '');
    n := base_notes;
    end_t := arr_t;
    if arr_t is not null and (dep_t is null or arr_next_day or arr_t <= dep_t) then
      n := concat_ws(E'\n', n, 'Arrives ' || to_char(arr_t, 'HH24:MI') || case when arr_next_day then ' (next day)' else '' end);
      end_t := null;
    end if;
    desired := desired || jsonb_build_object(
      'slot', 'leg', 'day', start_d, 'title', t,
      'start', dep_t, 'end', end_t, 'location', dep, 'notes', n, 'sort', 0
    );
    if ret_d is not null and dep_city is not null and dest_city is not null then
      desired := desired || jsonb_build_object(
        'slot', 'return', 'day', ret_d,
        'title', case when kind = 'flight' then 'Flight ' else '' end || dest_city || ' → ' || dep_city,
        'start', null, 'end', null, 'location', dest, 'notes', base_notes, 'sort', 720
      );
    end if;
  elsif kind = 'hotel' then
    base_notes := nullif(concat_ws(' · ',
      case when provider is not null and provider <> nm then provider end,
      'Ref ' || ref,
      case when start_d is not null and end_d is not null
        then (end_d - start_d)::text || case when end_d - start_d = 1 then ' night' else ' nights' end
      end
    ), '');
    if start_d is not null then
      desired := desired || jsonb_build_object(
        'slot', 'check_in', 'day', start_d, 'title', 'Check-in: ' || nm,
        'start', null, 'end', null, 'location', dest, 'notes', base_notes, 'sort', 1440
      );
    end if;
    if end_d is not null and (start_d is null or end_d > start_d) then
      desired := desired || jsonb_build_object(
        'slot', 'check_out', 'day', end_d, 'title', 'Check-out: ' || nm,
        'start', null, 'end', null, 'location', dest, 'notes', null, 'sort', -1
      );
    end if;
  elsif kind = 'activity' and start_d is not null then
    n := nullif(concat_ws(' · ',
      case when provider is not null and provider <> nm then provider end,
      'Ref ' || ref,
      case when end_d is not null and end_d > start_d then 'Until ' || to_char(end_d, 'Dy DD Mon') end
    ), '');
    desired := desired || jsonb_build_object(
      'slot', 'activity', 'day', start_d, 'title', nm,
      'start', dep_t, 'end', null, 'location', dest, 'notes', n, 'sort', 720
    );
  end if;

  -- Drop items for parts the booking no longer has.
  delete from public.itinerary_items i
   where i.source_attachment_id = a.id
     and not exists (
       select 1 from jsonb_array_elements(desired) x where x->>'slot' = i.source_slot
     );

  if jsonb_array_length(desired) = 0 then
    return;
  end if;

  actor := coalesce(
    a.created_by,
    (select tm.user_id from public.trip_members tm
      where tm.trip_id = a.trip_id and tm.role = 'owner'
      order by tm.joined_at limit 1)
  );
  if actor is null then
    return;
  end if;

  for it in select value from jsonb_array_elements(desired) loop
    t := it->>'title';
    d := (it->>'day')::date;
    existing_id := null;
    select i.id into existing_id from public.itinerary_items i
     where i.source_attachment_id = a.id and i.source_slot = it->>'slot';

    if existing_id is not null then
      update public.itinerary_items i set
        day_date = d,
        title = t,
        start_time = (it->>'start')::time,
        end_time = (it->>'end')::time,
        location_text = it->>'location',
        notes = it->>'notes',
        status = 'booked',
        updated_at = now()
      where i.id = existing_id
        and (i.day_date, i.title, i.start_time, i.end_time, i.location_text, i.notes, i.status)
          is distinct from (d, t, (it->>'start')::time, (it->>'end')::time, it->>'location', it->>'notes', 'booked');
      continue;
    end if;

    -- A return leg guessed from another booking gives way to the real leg.
    if it->>'slot' <> 'return' then
      delete from public.itinerary_items i
       where i.trip_id = a.trip_id
         and i.day_date = d
         and i.source_slot = 'return'
         and i.source_attachment_id <> a.id
         and lower(btrim(i.title)) = lower(btrim(t));
    end if;

    -- Already in the itinerary (added by hand, or a second copy of the same
    -- ticket): don't add it twice.
    if exists (
      select 1 from public.itinerary_items i
       where i.trip_id = a.trip_id
         and i.day_date = d
         and lower(btrim(i.title)) = lower(btrim(t))
    ) then
      continue;
    end if;

    insert into public.itinerary_items (
      trip_id, day_date, title, start_time, end_time, location_text, notes,
      status, sort_order, created_by, source_attachment_id, source_slot
    ) values (
      a.trip_id, d, t, (it->>'start')::time, (it->>'end')::time, it->>'location', it->>'notes',
      'booked', coalesce((it->>'sort')::int, 0), actor, a.id, it->>'slot'
    );
  end loop;

  if a.itinerary_item_id is null then
    select i.id into first_id from public.itinerary_items i
     where i.source_attachment_id = a.id
     order by i.day_date, i.start_time nulls last
     limit 1;
    if first_id is not null then
      update public.attachments set itinerary_item_id = first_id where id = a.id;
    end if;
  end if;
end;
$$;

revoke all on function public.sync_booking_to_itinerary(uuid, boolean) from public, anon, authenticated;

-- 4. Keep the itinerary in step with the booking.
create or replace function public.trg_attachments_sync_itinerary()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    if tg_op = 'INSERT' then
      if new.booking_data is not null then
        perform public.sync_booking_to_itinerary(new.id);
      end if;
    elsif new.booking_data is distinct from old.booking_data
       or new.is_private is distinct from old.is_private
       or new.type is distinct from old.type
       or new.title is distinct from old.title then
      perform public.sync_booking_to_itinerary(new.id);
    end if;
  exception when others then
    raise log 'sync_booking_to_itinerary(%) failed: % %', new.id, sqlstate, sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.trg_attachments_sync_itinerary() from public, anon, authenticated;

drop trigger if exists trg_attachments_sync_itinerary on public.attachments;
create trigger trg_attachments_sync_itinerary
  after insert or update of booking_data, is_private, type, title
  on public.attachments
  for each row
  execute function public.trg_attachments_sync_itinerary();

-- 5. Items made from a booking don't send their own push: the booking is the
--    news, and a hotel would otherwise buzz everyone twice.
create or replace function public.trigger_push_itinerary_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _trip_name text;
  _verb text;
begin
  if new.source_attachment_id is not null then
    return new;
  end if;
  begin
    select name into _trip_name from trips where id = new.trip_id;
    if tg_op = 'INSERT' then
      _verb := 'New item';
    else
      _verb := 'Updated';
    end if;
    perform notify_trip_members_push(
      new.trip_id,
      new.created_by,
      'new_activity',
      coalesce(_trip_name, 'Trip') || ': Itinerary ' || lower(_verb),
      _verb || ': ' || left(new.title, 100),
      '/trips/' || new.trip_id || '/itinerary'
    );
  exception when others then
    raise log 'trigger_push_itinerary_change failed for %: % %', new.id, sqlstate, sqlerrm;
  end;
  return new;
end;
$$;

-- 6. Backfill: bookings already in trips get their itinerary items now.
do $$
declare
  r record;
begin
  for r in
    select id from public.attachments
     where booking_data is not null and not is_private
  loop
    begin
      perform public.sync_booking_to_itinerary(r.id, true);
    exception when others then
      raise log 'backfill sync_booking_to_itinerary(%) failed: % %', r.id, sqlstate, sqlerrm;
    end;
  end loop;
end;
$$;
