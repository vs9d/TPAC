-- =====================================================================
-- TPAC Creators: trusted creators. With auto_approve on, a creator's
-- designs go live as soon as they publish, without waiting for review
-- (staff can still hide any design, and turn the option off).
-- Run once in the Supabase SQL Editor (safe to run again).
-- =====================================================================
alter table public.creators add column if not exists auto_approve boolean not null default false;
alter table public.creators add column if not exists auto_approved_at timestamptz;
