-- =====================================================================
-- TPAC Club: points, tiers and member rewards for signed-in customers.
--
--   club_ledger   every points movement, written only by the database
--                 (earn on delivery, reverse on cancel/return, redeem, bonus,
--                 staff adjustment). Balance = sum(points). Never edited.
--   Earning:      when an order with an account is delivered:
--                 floor((subtotal - discount) / 1000) × points_per_1000 × the
--                 tier multiplier at that moment (snapshotted on the row).
--                 Leaving "delivered" (cancel / return) reverses it.
--   Tiers:        by delivered spend in the last 12 months (settings).
--   Redeeming:    points → a one-time coupon (the store's discount codes), done
--                 atomically by club_redeem (balance checked under a lock).
--   Gold:         one free-delivery coupon per month (club_claim_free_delivery).
-- Settings live in website_settings key 'club' (Admin → TPAC Club).
-- RLS on with no policies: only the server reads and writes.
-- Run once in the Supabase SQL Editor (safe to run again).
-- =====================================================================

insert into public.website_settings (key, value) values ('club', '{
  "enabled": true,
  "points_per_1000": 1,
  "point_value": 50,
  "redeem_options": [100, 200, 500],
  "coupon_days": 60,
  "welcome_bonus": 50,
  "tiers": [
    {"key": "bronze", "name_ar": "برونزي", "name_en": "Bronze", "min_spend": 0, "multiplier": 1, "free_delivery_monthly": false},
    {"key": "silver", "name_ar": "فضي", "name_en": "Silver", "min_spend": 150000, "multiplier": 1.25, "free_delivery_monthly": false},
    {"key": "gold", "name_ar": "ذهبي", "name_en": "Gold", "min_spend": 400000, "multiplier": 1.5, "free_delivery_monthly": true}
  ]
}'::jsonb) on conflict (key) do nothing;

create table if not exists public.club_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('earn', 'reverse', 'redeem', 'bonus', 'adjust')),
  points int not null check (points <> 0),
  order_id uuid references public.orders(id) on delete set null,
  order_number text,
  multiplier numeric(4, 2),
  coupon_code text,
  note text check (note is null or length(note) <= 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists club_ledger_user on public.club_ledger(user_id, created_at desc);
create unique index if not exists club_ledger_one_earn on public.club_ledger(order_id) where kind = 'earn';
create unique index if not exists club_ledger_one_welcome on public.club_ledger(user_id) where kind = 'bonus' and note = 'welcome';
alter table public.club_ledger enable row level security;

-- the coupons members got from the club (to list "my coupons" and to never give one month's free delivery twice)
create table if not exists public.club_coupons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  discount_code_id uuid not null references public.discount_codes(id) on delete cascade,
  code text not null,
  kind text not null check (kind in ('points', 'free_delivery')),
  period text,
  created_at timestamptz not null default now()
);
create unique index if not exists club_coupons_one_free_delivery on public.club_coupons(user_id, period) where kind = 'free_delivery';
create index if not exists club_coupons_user on public.club_coupons(user_id, created_at desc);
alter table public.club_coupons enable row level security;

-- nobody edits the ledger: only inserts
create or replace function public.club_ledger_no_edit() returns trigger language plpgsql as $$
begin raise exception 'club_ledger rows cannot be changed'; end $$;
drop trigger if exists club_ledger_no_edit on public.club_ledger;
create trigger club_ledger_no_edit before update on public.club_ledger for each row execute function public.club_ledger_no_edit();

/** Delivered spend (subtotal − discount) in the last 12 months. */
create or replace function public.club_spend_12m(p_user uuid) returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(greatest(subtotal - discount_total, 0)), 0)::int from public.orders
  where user_id = p_user and status = 'delivered' and created_at > now() - interval '365 days';
$$;

/** The member's tier object for a spend (highest tier whose min_spend is reached). */
create or replace function public.club_tier_for(p_spend int) returns jsonb language sql stable security definer set search_path = public as $$
  select t from jsonb_array_elements(coalesce((select value -> 'tiers' from public.website_settings where key = 'club'), '[]'::jsonb)) t
  where coalesce((t ->> 'min_spend')::int, 0) <= p_spend
  order by coalesce((t ->> 'min_spend')::int, 0) desc limit 1;
$$;

create or replace function public.club_on_order_status() returns trigger language plpgsql security definer set search_path = public as $$
declare
  s jsonb := (select value from public.website_settings where key = 'club');
  v_mult numeric;
  v_points int;
  v_earned int;
begin
  if new.status = old.status or new.user_id is null or s is null then return new; end if;
  if new.status = 'delivered' and coalesce((s ->> 'enabled')::boolean, true) then
    if exists (select 1 from public.club_ledger where order_id = new.id and kind = 'earn') then
      -- delivered again after a reversal: earn again only what was reversed
      select coalesce(sum(points), 0) into v_earned from public.club_ledger where order_id = new.id and kind in ('earn', 'reverse', 'adjust');
      if v_earned <= 0 then
        insert into public.club_ledger (user_id, kind, points, order_id, order_number, note)
        select new.user_id, 'adjust', points, new.id, new.order_number, 'delivered again' from public.club_ledger where order_id = new.id and kind = 'earn';
      end if;
      return new;
    end if;
    v_mult := coalesce((public.club_tier_for(public.club_spend_12m(new.user_id) - greatest(new.subtotal - new.discount_total, 0)) ->> 'multiplier')::numeric, 1);
    v_points := floor(greatest(new.subtotal - new.discount_total, 0) / 1000.0 * coalesce((s ->> 'points_per_1000')::numeric, 1) * v_mult)::int;
    if v_points > 0 then
      insert into public.club_ledger (user_id, kind, points, order_id, order_number, multiplier)
      values (new.user_id, 'earn', v_points, new.id, new.order_number, v_mult);
      insert into public.notifications (audience, user_id, order_id, channel, event, title, body, link)
      values ('customer', new.user_id, new.id, 'in_app', 'club.earned', 'نادي TPAC: كسبت ' || v_points || ' نقطة ⭐',
              'من طلبك ' || new.order_number || '. حوّل نقاطك لكوبون خصم من صفحة النادي.', '/ar/account/club');
    end if;
  elsif old.status = 'delivered' then
    -- cancelled or returned after delivery: the points go back
    select coalesce(sum(points), 0) into v_earned from public.club_ledger where order_id = new.id and kind in ('earn', 'reverse', 'adjust');
    if v_earned > 0 then
      insert into public.club_ledger (user_id, kind, points, order_id, order_number, note)
      values (new.user_id, 'reverse', -v_earned, new.id, new.order_number, 'order ' || new.status);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists club_on_order_status on public.orders;
create trigger club_on_order_status after update of status on public.orders
  for each row execute function public.club_on_order_status();

/** Points → a one-time coupon. Balance checked under a per-member lock; the coupon is a normal discount code. */
create or replace function public.club_redeem(p_user uuid, p_points int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s jsonb := (select value from public.website_settings where key = 'club');
  v_balance int;
  v_value int;
  v_code text;
  v_id uuid;
  v_days int := coalesce((s ->> 'coupon_days')::int, 60);
begin
  if s is null or not coalesce((s ->> 'enabled')::boolean, true) then raise exception 'club_disabled'; end if;
  if not (s -> 'redeem_options') @> to_jsonb(p_points) then raise exception 'invalid_option'; end if;
  perform pg_advisory_xact_lock(hashtext('club:' || p_user::text));
  select coalesce(sum(points), 0) into v_balance from public.club_ledger where user_id = p_user;
  if v_balance < p_points then raise exception 'insufficient_points'; end if;
  v_value := p_points * coalesce((s ->> 'point_value')::int, 50);
  v_code := 'CLUB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.discount_codes (code, description, type, value, max_uses, max_uses_per_customer, starts_at, ends_at, is_active)
  values (v_code, 'TPAC Club — ' || p_points || ' points', 'fixed', v_value, 1, 1, now(), now() + make_interval(days => v_days), true)
  returning id into v_id;
  insert into public.club_ledger (user_id, kind, points, coupon_code, note) values (p_user, 'redeem', -p_points, v_code, v_value || ' IQD coupon');
  insert into public.club_coupons (user_id, discount_code_id, code, kind) values (p_user, v_id, v_code, 'points');
  return jsonb_build_object('code', v_code, 'value', v_value, 'ends_at', now() + make_interval(days => v_days), 'balance', v_balance - p_points);
end $$;

/** Gold perk: one free-delivery coupon per calendar month. */
create or replace function public.club_claim_free_delivery(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tier jsonb := public.club_tier_for(public.club_spend_12m(p_user));
  v_period text := to_char(now() at time zone 'Asia/Baghdad', 'YYYY-MM');
  v_code text;
  v_id uuid;
begin
  if not coalesce((v_tier ->> 'free_delivery_monthly')::boolean, false) then raise exception 'not_eligible'; end if;
  perform pg_advisory_xact_lock(hashtext('club:' || p_user::text));
  if exists (select 1 from public.club_coupons where user_id = p_user and kind = 'free_delivery' and period = v_period) then raise exception 'already_claimed'; end if;
  v_code := 'SHIP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.discount_codes (code, description, type, value, max_uses, max_uses_per_customer, starts_at, ends_at, is_active)
  values (v_code, 'TPAC Club — free delivery ' || v_period, 'free_shipping', 0, 1, 1, now(), (date_trunc('month', now() at time zone 'Asia/Baghdad') + interval '1 month') at time zone 'Asia/Baghdad', true)
  returning id into v_id;
  insert into public.club_coupons (user_id, discount_code_id, code, kind, period) values (p_user, v_id, v_code, 'free_delivery', v_period);
  return jsonb_build_object('code', v_code, 'period', v_period);
end $$;

/** Welcome bonus, once per account. */
create or replace function public.club_welcome(p_user uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v int := coalesce(((select value from public.website_settings where key = 'club') ->> 'welcome_bonus')::int, 0);
begin
  if v <= 0 then return 0; end if;
  insert into public.club_ledger (user_id, kind, points, note) values (p_user, 'bonus', v, 'welcome') on conflict do nothing;
  return v;
exception when unique_violation then return 0;
end $$;

revoke all on function public.club_redeem(uuid, int) from public, anon, authenticated;
revoke all on function public.club_claim_free_delivery(uuid) from public, anon, authenticated;
revoke all on function public.club_welcome(uuid) from public, anon, authenticated;
revoke all on function public.club_spend_12m(uuid) from public, anon, authenticated;
revoke all on function public.club_tier_for(int) from public, anon, authenticated;
grant execute on function public.club_redeem(uuid, int) to service_role;
grant execute on function public.club_claim_free_delivery(uuid) to service_role;
grant execute on function public.club_welcome(uuid) to service_role;
grant execute on function public.club_spend_12m(uuid) to service_role;
grant execute on function public.club_tier_for(int) to service_role;
