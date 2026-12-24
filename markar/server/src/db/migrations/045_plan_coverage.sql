-- A service or car type added to a plan now reaches the people already subscribed to it; until now they kept the list
-- as it was on the day they bought. Nothing is ever taken away from them. (Later edits: syncPlanCoverage.)
UPDATE customer_subscriptions s SET plan_snapshot = s.plan_snapshot || jsonb_build_object('service_ids',
    (SELECT jsonb_agg(x ORDER BY x) FROM (SELECT jsonb_array_elements_text(s.plan_snapshot->'service_ids')::int AS x UNION SELECT unnest(p.service_ids)) u))
  FROM subscription_plans p
 WHERE p.id = s.plan_id AND p.deleted_at IS NULL AND s.expires_at > now()
   AND NOT (s.plan_snapshot->'service_ids' @> to_jsonb(p.service_ids));
UPDATE customer_subscriptions s SET plan_snapshot = s.plan_snapshot || jsonb_build_object('vehicle_type_ids',
    CASE WHEN cardinality(p.vehicle_type_ids) = 0 THEN '[]'::jsonb ELSE
      (SELECT jsonb_agg(x ORDER BY x) FROM (SELECT jsonb_array_elements_text(s.plan_snapshot->'vehicle_type_ids')::int AS x UNION SELECT unnest(p.vehicle_type_ids)) u) END)
  FROM subscription_plans p
 WHERE p.id = s.plan_id AND p.deleted_at IS NULL AND s.expires_at > now()
   AND COALESCE(p.prices, '{}'::jsonb) = '{}'::jsonb AND s.plan_snapshot->>'vehicle_type_id' IS NULL
   AND jsonb_array_length(COALESCE(s.plan_snapshot->'vehicle_type_ids', '[]')) > 0
   AND (cardinality(p.vehicle_type_ids) = 0 OR NOT (s.plan_snapshot->'vehicle_type_ids' @> to_jsonb(p.vehicle_type_ids)));
