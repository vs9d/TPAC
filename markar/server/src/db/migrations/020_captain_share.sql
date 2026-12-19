-- How much the captain gets from a wash, by car type and/or service (e.g. SUV, sedan, VIP wash).
-- The most specific rule wins: car type + service, then service, then car type; with no rule the default company
-- commission in settings applies. A captain's own commission (on their profile) still overrides everything.
CREATE TABLE captain_share_rules (
  id              serial PRIMARY KEY,
  vehicle_type_id int REFERENCES vehicle_types(id) ON DELETE CASCADE,
  service_id      int REFERENCES services(id) ON DELETE CASCADE,
  share_type      text NOT NULL CHECK (share_type IN ('percent','fixed')),
  share_value     numeric(12,2) NOT NULL CHECK (share_value >= 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (share_type <> 'percent' OR share_value <= 100)
);
CREATE UNIQUE INDEX captain_share_rules_scope ON captain_share_rules (COALESCE(vehicle_type_id, 0), COALESCE(service_id, 0));
