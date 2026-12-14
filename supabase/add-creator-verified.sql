-- Blue verified badge for creators: shown next to their name on their public page, in creator lists (website + app),
-- with the line "مبدع موثّق من TPAC". Turned on or off from admin → creators → the creator.
alter table public.creators add column if not exists is_verified boolean not null default false;
alter table public.creators add column if not exists verified_at timestamptz;
