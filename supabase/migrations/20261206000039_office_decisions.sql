-- =====================================================================
-- Office ("مكتبي"): the owner's decisions board.
--   office_decisions  things the office roles prepared that wait for the
--                     owner's yes or no (money, customers, publishing).
-- Admins only: staff cannot read or change it (RLS).
-- Run once in the Supabase SQL Editor (safe to run again):
-- supabase/add-office.sql is the same file.
-- =====================================================================

create table if not exists public.office_decisions (
  id uuid primary key default gen_random_uuid(),
  body text not null check (length(btrim(body)) between 1 and 1000),
  role text check (role is null or role ~ '^[a-z-]{1,40}$'),
  impact text not null default 'other' check (impact in ('money', 'customer', 'reputation', 'deadline', 'other')),
  suggestion text check (suggestion is null or length(suggestion) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check ((status = 'pending') = (decided_at is null))
);

create index if not exists office_decisions_status_idx on public.office_decisions(status, created_at desc);

alter table public.office_decisions enable row level security;

drop policy if exists office_decisions_admin on public.office_decisions;
create policy office_decisions_admin on public.office_decisions
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
