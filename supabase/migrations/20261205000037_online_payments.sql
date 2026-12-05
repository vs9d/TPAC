-- =====================================================================
-- Online payments (Wayl).
--   orders.payment_reference  the referenceId of the order's current Wayl link
--                             (TP100123, then TP100123-2 … when the customer retries)
--   orders.paid_at            when the gateway confirmed the payment
--   record_online_payment()   the server (service role only) records what the
--                             gateway reported, after verifying it:
--     paid      → payment_status = paid (never twice); staff are notified.
--     failed    → payment_status = failed; an order nobody has touched yet
--                 (still "received") is cancelled and its stock restored.
--                 A paid or refunded order is never downgraded.
--     refunded  → payment_status = refunded (only from paid).
-- Run once in the Supabase SQL Editor (safe to run again).
-- =====================================================================

alter table public.orders add column if not exists paid_at timestamptz;
create index if not exists orders_payment_reference_idx on public.orders(payment_reference) where payment_reference is not null;
create index if not exists orders_online_pending_idx on public.orders(created_at) where payment_method = 'online' and payment_status = 'pending';

create or replace function public.record_online_payment(p_order_id uuid, p_result text, p_reference text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  it record;
  v_new_qty int;
  v_cancelled boolean := false;
begin
  if p_result not in ('paid', 'failed', 'refunded') then
    raise exception 'invalid_result' using errcode = '22023';
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if o.payment_method <> 'online' then
    raise exception 'not_online_order' using errcode = '22023';
  end if;

  if p_result = 'paid' then
    if o.payment_status in ('paid', 'refunded') then
      return jsonb_build_object('order_id', o.id, 'changed', false, 'payment_status', o.payment_status);
    end if;
    update public.orders set payment_status = 'paid', paid_at = now(),
      payment_reference = coalesce(nullif(p_reference, ''), payment_reference)
     where id = o.id;
    insert into public.notifications (audience, channel, event, title, body, order_id, link)
    values ('admin', 'in_app', 'payment.paid', 'تم الدفع إلكترونياً ' || o.order_number,
            o.customer_name || ' — ' || o.total || ' IQD', o.id, '/admin/orders/' || o.id);
    if o.status = 'cancelled' then
      -- paid after the order had already been given up on: staff decide (revive or refund)
      insert into public.notifications (audience, channel, event, title, body, order_id, link)
      values ('admin', 'in_app', 'payment.paid_after_cancel', 'دفع على طلب ملغى ' || o.order_number,
              'راجع الطلب: إما إعادة تفعيله أو استرجاع المبلغ', o.id, '/admin/orders/' || o.id);
    end if;
    return jsonb_build_object('order_id', o.id, 'changed', true, 'payment_status', 'paid', 'order_cancelled', o.status = 'cancelled');
  end if;

  if p_result = 'refunded' then
    if o.payment_status <> 'paid' then
      return jsonb_build_object('order_id', o.id, 'changed', false, 'payment_status', o.payment_status);
    end if;
    update public.orders set payment_status = 'refunded' where id = o.id;
    return jsonb_build_object('order_id', o.id, 'changed', true, 'payment_status', 'refunded');
  end if;

  -- failed
  if o.payment_status in ('paid', 'refunded', 'failed') then
    return jsonb_build_object('order_id', o.id, 'changed', false, 'payment_status', o.payment_status);
  end if;

  if o.status = 'received' then
    if o.stock_committed then
      for it in select variant_id, quantity from public.order_items where order_id = o.id and variant_id is not null order by variant_id loop
        update public.inventory set quantity = quantity + it.quantity where variant_id = it.variant_id
          returning quantity into v_new_qty;
        if found then
          insert into public.inventory_transactions (variant_id, change, quantity_after, reason, order_id, created_by, note)
          values (it.variant_id, it.quantity, v_new_qty, 'cancellation', o.id, null, 'Order ' || o.order_number || ' — online payment not completed');
        end if;
        update public.products p set sales_count = greatest(p.sales_count - it.quantity, 0)
          from public.product_variants v where v.id = it.variant_id and p.id = v.product_id;
      end loop;
    end if;
    update public.orders set status = 'cancelled', stock_committed = false, payment_status = 'failed' where id = o.id;
    insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
    values (o.id, o.status, 'cancelled', coalesce(nullif(trim(p_note), ''), 'Online payment not completed'), null);
    v_cancelled := true;
  else
    update public.orders set payment_status = 'failed' where id = o.id;
  end if;

  return jsonb_build_object('order_id', o.id, 'changed', true, 'payment_status', 'failed', 'order_cancelled', v_cancelled);
end $$;

revoke execute on function public.record_online_payment(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.record_online_payment(uuid, text, text, text) to service_role;
