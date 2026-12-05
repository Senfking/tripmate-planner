-- "How to pay me": each user's payment details, shown to trip-mates in
-- Settle up so a debt can be paid in one tap (Revolut / PayPal / Wise links,
-- IBAN to copy, or a free-text note such as "TWINT +41 …").
--
-- Visibility: the owner, plus anyone who shares at least one trip with them
-- (public.shares_trip_with). Only the owner can write their row.
-- Idempotent.

create table if not exists public.payment_methods (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revolut text check (revolut is null or revolut ~ '^[A-Za-z0-9._-]{1,40}$'),
  paypal text check (paypal is null or paypal ~ '^[A-Za-z0-9._-]{1,40}$'),
  wise text check (wise is null or wise ~ '^[A-Za-z0-9._-]{1,40}$'),
  iban text check (iban is null or iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$'),
  account_name text check (account_name is null or char_length(account_name) <= 80),
  note text check (note is null or char_length(note) <= 160),
  updated_at timestamptz not null default now()
);

alter table public.payment_methods enable row level security;

drop policy if exists "payment_methods_select_self_or_tripmate" on public.payment_methods;
create policy "payment_methods_select_self_or_tripmate"
  on public.payment_methods for select
  to authenticated
  using (user_id = auth.uid() or public.shares_trip_with(user_id));

drop policy if exists "payment_methods_insert_own" on public.payment_methods;
create policy "payment_methods_insert_own"
  on public.payment_methods for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "payment_methods_update_own" on public.payment_methods;
create policy "payment_methods_update_own"
  on public.payment_methods for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "payment_methods_delete_own" on public.payment_methods;
create policy "payment_methods_delete_own"
  on public.payment_methods for delete
  to authenticated
  using (user_id = auth.uid());

comment on table public.payment_methods is
  'Per-user payment details for settling up; visible to the user and their trip-mates.';
