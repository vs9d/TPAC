-- =====================================================================
-- Orders ↔ products, creators and design files, by fixed ids, kept as they were at the sale.
--
--   order_items.product_ref       the product's id (stays even if the product is deleted later)
--   order_items.product_snapshot  {id, slug, name_ar, name_en, type_id, type_ar, type_en} at the sale
--   order_items.creator_id        the creator who owns the design (Creator ID)
--   order_items.creator_product_id the creator's design (Design ID)
--   order_items.creator_snapshot  {id, username, display_name, avatar_url, design_id, title}
--   order_items.design_files      the original print files of the product at the sale:
--                                 [{design_id, area_code, area_ar, area_en, path, url, width, height, cm_w, cm_h}]
--   order_items.design_paths      the same files' storage paths (kept in storage while an order uses them)
--   orders.has_creator_items      at least one line is a creator's product (order source)
--   order_status 'packaging'      a production step between quality check and ready for delivery
--
-- Filled by a trigger when an order line is created; older orders are filled once below.
-- Run once in the Supabase SQL Editor (safe to run again).
-- =====================================================================

alter type public.order_status add value if not exists 'packaging' after 'quality_check';

-- ranks compare as text, so this works in the same run as the new value
create or replace function public.order_status_rank(s public.order_status)
returns int language sql immutable as $$
  select case s::text
    when 'received' then 1 when 'confirmed' then 2 when 'preparing' then 3
    when 'printing' then 4 when 'quality_check' then 5 when 'packaging' then 6 when 'ready_to_ship' then 7
    when 'shipped' then 8 when 'delivered' then 9 when 'cancelled' then 99 end
$$;

-- open orders on the dashboard include the new step
create or replace function public.admin_dashboard_stats(p_from timestamptz default now() - interval '30 days', p_to timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total_orders', (select count(*) from public.orders where created_at between p_from and p_to),
    'pending_orders', (select count(*) from public.orders where status::text in ('received', 'confirmed', 'preparing', 'printing', 'quality_check', 'packaging', 'ready_to_ship')),
    'completed_orders', (select count(*) from public.orders where status = 'delivered' and created_at between p_from and p_to),
    'cancelled_orders', (select count(*) from public.orders where status = 'cancelled' and created_at between p_from and p_to),
    'total_sales', (select coalesce(sum(total), 0) from public.orders where status <> 'cancelled' and created_at between p_from and p_to),
    'revenue', (select coalesce(sum(total - delivery_fee), 0) from public.orders where status = 'delivered' and created_at between p_from and p_to),
    'customers', (select count(*) from public.customer_profiles where role = 'customer'),
    'new_bulk_requests', (select count(*) from public.bulk_order_requests where status = 'new'),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'total', t, 'orders', c) order by d), '[]'::jsonb) from (
        select date_trunc('day', created_at)::date as d, sum(total) as t, count(*) as c
          from public.orders where status <> 'cancelled' and created_at between p_from and p_to group by 1) s),
    'best_sellers', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select oi.product_id, max(oi.name_ar) as name_ar, max(oi.name_en) as name_en, sum(oi.quantity) as units, sum(oi.line_total) as revenue
          from public.order_items oi join public.orders o on o.id = oi.order_id
         where o.status <> 'cancelled' and o.created_at between p_from and p_to and oi.product_id is not null
         group by oi.product_id order by sum(oi.quantity) desc limit 5) x),
    'low_stock', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select pv.id as variant_id, pv.sku, p.name_ar, p.name_en, i.quantity, i.low_stock_threshold
          from public.inventory i join public.product_variants pv on pv.id = i.variant_id join public.products p on p.id = pv.product_id
         where i.quantity <= i.low_stock_threshold and pv.is_active order by i.quantity asc limit 10) x)
  );
end $$;

alter table public.order_items add column if not exists product_ref uuid;
alter table public.order_items add column if not exists product_snapshot jsonb;
alter table public.order_items add column if not exists creator_id uuid references public.creators(user_id) on delete set null;
alter table public.order_items add column if not exists creator_product_id uuid references public.creator_products(id) on delete set null;
alter table public.order_items add column if not exists creator_snapshot jsonb;
alter table public.order_items add column if not exists design_files jsonb not null default '[]'::jsonb;
alter table public.order_items add column if not exists design_paths text[] not null default '{}';
create index if not exists order_items_creator_idx on public.order_items(creator_id) where creator_id is not null;
create index if not exists order_items_creator_product_idx on public.order_items(creator_product_id) where creator_product_id is not null;
create index if not exists order_items_design_paths_idx on public.order_items using gin (design_paths);

alter table public.orders add column if not exists has_creator_items boolean not null default false;
create index if not exists orders_creator_items_idx on public.orders(created_at desc) where has_creator_items;

-- what a product line is, at this moment
create or replace function public.order_item_links(p_product uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'product', (select jsonb_build_object('id', p.id, 'slug', p.slug, 'name_ar', p.name_ar, 'name_en', p.name_en,
                  'type_id', t.id, 'type_ar', t.name_ar, 'type_en', t.name_en)
                from public.products p left join public.product_types t on t.id = p.product_type_id where p.id = p_product),
    'creator', (select jsonb_build_object('id', c.user_id, 'username', c.username, 'display_name', c.display_name, 'avatar_url', c.avatar_url,
                  'design_id', cp.id, 'title', cp.title)
                from public.creator_products cp join public.creators c on c.user_id = cp.creator_id where cp.product_id = p_product),
    'files', coalesce((select jsonb_agg(jsonb_build_object('design_id', d.id, 'area_code', a.code, 'area_ar', a.name_ar, 'area_en', a.name_en,
                  'path', d.artwork_path, 'url', d.artwork_url, 'width', d.artwork_width, 'height', d.artwork_height,
                  'cm_w', round(a.max_width_cm * d.width, 1), 'cm_h', round(a.max_height_cm * d.height, 1)) order by d.sort_order)
                from public.product_designs d join public.product_print_areas a on a.id = d.area_id where d.product_id = p_product), '[]'::jsonb)
  )
$$;
revoke execute on function public.order_item_links(uuid) from public, anon, authenticated;

create or replace function public.order_item_snapshot()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  l jsonb;
begin
  if new.product_id is null then return new; end if;
  l := public.order_item_links(new.product_id);
  new.product_ref := new.product_id;
  new.product_snapshot := l -> 'product';
  if l -> 'creator' is not null and jsonb_typeof(l -> 'creator') = 'object' then
    new.creator_id := (l -> 'creator' ->> 'id')::uuid;
    new.creator_product_id := (l -> 'creator' ->> 'design_id')::uuid;
    new.creator_snapshot := l -> 'creator';
  end if;
  new.design_files := coalesce(l -> 'files', '[]'::jsonb);
  new.design_paths := coalesce((select array_agg(f ->> 'path') from jsonb_array_elements(new.design_files) f where f ->> 'path' is not null), '{}');
  return new;
end $$;

drop trigger if exists order_item_snapshot on public.order_items;
create trigger order_item_snapshot before insert on public.order_items
  for each row execute function public.order_item_snapshot();

create or replace function public.order_mark_creator_items()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.creator_id is not null then
    update public.orders set has_creator_items = true where id = new.order_id and not has_creator_items;
  end if;
  return new;
end $$;

drop trigger if exists order_mark_creator_items on public.order_items;
create trigger order_mark_creator_items after insert on public.order_items
  for each row execute function public.order_mark_creator_items();

-- older orders: fill once from what is known now (the product's current files; the creator from the sale's earning first)
update public.order_items i set
  product_ref = i.product_id,
  product_snapshot = l -> 'product',
  creator_id = coalesce((select e.creator_id from public.creator_earnings e where e.order_item_id = i.id
                          and e.creator_id = (select cp.creator_id from public.creator_products cp where cp.id = e.creator_product_id) limit 1),
                        (l -> 'creator' ->> 'id')::uuid),
  creator_product_id = coalesce((select e.creator_product_id from public.creator_earnings e where e.order_item_id = i.id and e.creator_product_id is not null limit 1),
                                (l -> 'creator' ->> 'design_id')::uuid),
  creator_snapshot = case when jsonb_typeof(l -> 'creator') = 'object' then l -> 'creator' end,
  design_files = coalesce(l -> 'files', '[]'::jsonb),
  design_paths = coalesce((select array_agg(f ->> 'path') from jsonb_array_elements(coalesce(l -> 'files', '[]'::jsonb)) f where f ->> 'path' is not null), '{}')
from (select id, public.order_item_links(product_id) as l from public.order_items where product_id is not null and product_ref is null) x
where x.id = i.id;

update public.orders o set has_creator_items = true
 where not has_creator_items and exists (select 1 from public.order_items i where i.order_id = o.id and i.creator_id is not null);
