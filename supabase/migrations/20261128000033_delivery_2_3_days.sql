-- =====================================================================
-- Delivery: 2–3 days to Baghdad and every governorate (shown at checkout
-- next to each delivery option). Safe to run again.
-- =====================================================================
update public.delivery_zones set estimated_days_min = 2, estimated_days_max = 3
  where estimated_days_min is distinct from 2 or estimated_days_max is distinct from 3;
