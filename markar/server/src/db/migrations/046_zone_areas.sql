-- A zone can cover more than one area («البنوك» + «الشعب»…): `polygon` is the first one, `areas` the added ones,
-- [{"name": "...", "polygon": [[lat,lng], ...]}]. min/max lat/lng cover them all.
ALTER TABLE zones ADD COLUMN IF NOT EXISTS areas jsonb NOT NULL DEFAULT '[]';

-- Areas found by name are remembered (OpenStreetMap's search is a shared, rate-limited service).
CREATE TABLE IF NOT EXISTS place_searches (
  key     text PRIMARY KEY,
  places  jsonb NOT NULL,
  at      timestamptz NOT NULL DEFAULT now()
);
