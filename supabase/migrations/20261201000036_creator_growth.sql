-- =====================================================================
-- TPAC Creators: growth tools.
--   creator_links          a creator's tracked links (thetpac.com/c/<code>) with clicks;
--   order_attributions     which tracked link brought an order (set at checkout);
--   creator_stats_daily    + cart_adds; creator_cart_add() also notifies (at most hourly per design);
--   monthly goals          settings.creators.goals = [{pieces, bonus}]: once a creator has sold
--                          that many pieces this month, later sales earn the bonus on top
--                          (percentage points of the markup, or IQD per piece on a fixed rule),
--                          snapshotted on each earning (goal_bonus);
--   collaborations         creator_collaborators: a design's earning is split by share between
--                          its owner and accepted collaborators (one earning row each).
-- Run once in the Supabase SQL Editor (safe to run again).
-- =====================================================================

-- ------------------------------------------------------------------ tracked links
create table if not exists public.creator_links (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(user_id) on delete cascade,
  creator_product_id uuid references public.creator_products(id) on delete set null,
  code text not null unique check (code ~ '^[a-z0-9]{6,12}$'),
  label text not null check (length(label) between 1 and 60),
  clicks int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists creator_links_creator on public.creator_links(creator_id, created_at desc);
alter table public.creator_links enable row level security;

create table if not exists public.order_attributions (
  order_id uuid primary key references public.orders(id) on delete cascade,
  link_id uuid references public.creator_links(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists order_attributions_link on public.order_attributions(link_id);
alter table public.order_attributions enable row level security;

create or replace function public.creator_link_click(p_code text) returns jsonb
language sql security definer set search_path = public as $$
  update public.creator_links l set clicks = clicks + 1 where code = p_code
  returning jsonb_build_object('id', l.id, 'slug', (select p.slug from public.creator_products cp join public.products p on p.id = cp.product_id where cp.id = l.creator_product_id and p.is_published),
    'username', (select username from public.creators where user_id = l.creator_id));
$$;

-- ------------------------------------------------------------------ added to a bag
alter table public.creator_stats_daily add column if not exists cart_adds int not null default 0;

create or replace function public.creator_cart_add(p_product uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cp record;
begin
  select c.id, c.creator_id, c.title into cp from public.creator_products c join public.products p on p.id = c.product_id
    where c.product_id = p_product and c.status = 'approved' and p.is_published;
  if cp.id is null then return; end if;
  insert into public.creator_stats_daily (creator_id, day, cart_adds) values (cp.creator_id, current_date, 1)
  on conflict (creator_id, day) do update set cart_adds = creator_stats_daily.cart_adds + 1;
  -- a nudge, not a flood: at most one per design per hour
  if not exists (select 1 from public.creator_notifications where creator_id = cp.creator_id and kind = 'cart' and link = '/creator-studio/designs/' || cp.id and created_at > now() - interval '1 hour') then
    insert into public.creator_notifications (creator_id, kind, title, body, link, email_status)
    values (cp.creator_id, 'cart', 'حد ضاف تصميمك لسلته 🛒', '«' || cp.title || '» بسلة زبون هسه — شاركه بستوري حتى يكمل الطلب ويجي غيره.', '/creator-studio/designs/' || cp.id, 'skipped');
  end if;
end $$;

-- ------------------------------------------------------------------ collaborations
create table if not exists public.creator_collaborators (
  id uuid primary key default gen_random_uuid(),
  creator_product_id uuid not null references public.creator_products(id) on delete cascade,
  owner_id uuid not null references public.creators(user_id) on delete cascade,
  creator_id uuid not null references public.creators(user_id) on delete cascade,
  share_percent int not null check (share_percent between 1 and 90),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (creator_product_id, creator_id),
  check (owner_id <> creator_id)
);
create index if not exists creator_collaborators_creator on public.creator_collaborators(creator_id, status);
alter table public.creator_collaborators enable row level security;

-- one earning row per creator per order line (owner + collaborators)
alter table public.creator_earnings drop constraint if exists creator_earnings_order_item_id_key;
create unique index if not exists creator_earnings_item_creator on public.creator_earnings(order_item_id, creator_id);
alter table public.creator_earnings add column if not exists share_percent int not null default 100;
alter table public.creator_earnings add column if not exists goal_bonus int not null default 0;

-- monthly goals (defaults; editable in Admin → TPAC Creators → Settings)
update public.website_settings set value = value || '{"goals":[{"pieces":50,"bonus":5},{"pieces":150,"bonus":10}]}'::jsonb
  where key = 'creators' and not (value ? 'goals');

create or replace function public.creator_earning_on_item()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_creator uuid;
  cp public.creator_products;
  pt public.product_types;
  cr public.creators;
  s jsonb;
  v_mode text;
  v_value int;
  v_bonus int := 0;
  v_sold int;
  v_markup int;
  v_amount int;
  v_left int;
  v_part int;
  v_owner_share int;
  v_order public.orders;
  c record;
begin
  if new.product_id is null then return new; end if;
  select creator_id into v_creator from public.products where id = new.product_id;
  if v_creator is null then return new; end if;
  select * into cr from public.creators where user_id = v_creator;
  select * into cp from public.creator_products where product_id = new.product_id;
  if cr.user_id is null or cp.id is null then return new; end if;
  select * into pt from public.product_types where id = cp.product_type_id;
  select value into s from public.website_settings where key = 'creators';
  -- the rule: this creator's own > this garment's > the platform default
  v_mode := coalesce(cr.commission_mode, pt.creator_commission_mode, s ->> 'commission_mode', 'percent');
  v_value := coalesce(case when cr.commission_mode is not null then cr.commission_value end,
                      case when pt.creator_commission_mode is not null then pt.creator_commission_value end,
                      (s ->> 'commission_value')::int, 70);
  -- monthly goal reached before this sale → bonus on top
  -- pieces of the creator's own designs sold this month (Baghdad time), cancelled ones not counted
  select coalesce(sum(e.quantity), 0) into v_sold from public.creator_earnings e
    join public.creator_products x on x.id = e.creator_product_id and x.creator_id = v_creator
    where e.creator_id = v_creator and e.status <> 'void'
      and e.created_at >= date_trunc('month', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad';
  select coalesce(max((g ->> 'bonus')::int), 0) into v_bonus
    from jsonb_array_elements(coalesce(s -> 'goals', '[]'::jsonb)) g where (g ->> 'pieces')::int <= v_sold;
  -- the share comes out of what was added on top of TPAC's garment price
  v_markup := greatest(0, least(cp.markup, new.unit_price - cp.base_price));
  v_amount := case when v_mode = 'fixed' then (v_value + v_bonus) * new.quantity
                   else round(v_markup * least(v_value + v_bonus, 100) / 100.0)::int * new.quantity end;
  select * into v_order from public.orders where id = new.order_id;
  -- collaborators first (their share, rounded down); the owner keeps the rest
  v_left := v_amount;
  select 100 - coalesce(sum(share_percent), 0) into v_owner_share from public.creator_collaborators where creator_product_id = cp.id and status = 'accepted';
  for c in select creator_id, share_percent from public.creator_collaborators where creator_product_id = cp.id and status = 'accepted' loop
    v_part := floor(v_amount * c.share_percent / 100.0)::int;
    v_left := v_left - v_part;
    insert into public.creator_earnings (creator_id, order_id, order_item_id, creator_product_id, product_id, order_number, product_name, size_code,
      quantity, unit_price, base_price, markup, commission_mode, commission_value, amount, share_percent, goal_bonus)
    values (c.creator_id, new.order_id, new.id, cp.id, new.product_id, v_order.order_number, coalesce(cp.title, new.name_ar), new.size_code,
      new.quantity, new.unit_price, cp.base_price, v_markup, v_mode, v_value, v_part, c.share_percent, v_bonus)
    on conflict do nothing;
    insert into public.creator_notifications (creator_id, kind, title, body, link)
    values (c.creator_id, 'sale', 'بيعة جديدة بتصميم مشترك 🤝', cp.title || ' × ' || new.quantity || ' — حصتك ' || v_part || ' د.ع (' || c.share_percent || '٪)', '/creator-studio/orders');
  end loop;
  insert into public.creator_earnings (creator_id, order_id, order_item_id, creator_product_id, product_id, order_number, product_name, size_code,
    quantity, unit_price, base_price, markup, commission_mode, commission_value, amount, share_percent, goal_bonus)
  values (v_creator, new.order_id, new.id, cp.id, new.product_id, v_order.order_number, coalesce(cp.title, new.name_ar), new.size_code,
    new.quantity, new.unit_price, cp.base_price, v_markup, v_mode, v_value, v_left, v_owner_share, v_bonus)
  on conflict do nothing;
  insert into public.creator_notifications (creator_id, kind, title, body, link)
  values (v_creator, 'sale', 'بيعة جديدة 🎉', cp.title || ' × ' || new.quantity || ' — ربحك ' || v_left || ' د.ع' || case when v_bonus > 0 then ' (وياه مكافأة الهدف 🎯)' else '' end || ' — معلّق لحد ما يكتمل الطلب', '/creator-studio/orders');
  return new;
end $$;

revoke all on function public.creator_link_click(text) from public, anon, authenticated;
revoke all on function public.creator_cart_add(uuid) from public, anon, authenticated;
grant execute on function public.creator_link_click(text) to service_role;
grant execute on function public.creator_cart_add(uuid) to service_role;
