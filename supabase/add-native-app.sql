-- =====================================================================
-- TPAC phone app (App Store / Google Play).
--
-- native_push_tokens         one row per phone with the TPAC app that allowed notifications:
--                            iPhone → Apple (APNs) token, Android → Firebase (FCM) token.
--                            RLS on with no policies — only the server reads and writes it.
-- account_deletion_requests  "Delete my account" from a creator or a team member (their
--                            earnings / records are settled by the team first); customers'
--                            accounts are deleted straight away and never appear here.
-- Run once in the Supabase SQL Editor (safe to run again).
-- =====================================================================
create table if not exists public.native_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique check (length(token) between 20 and 4096),
  platform text not null check (platform in ('ios', 'android')),
  locale text not null default 'ar' check (locale in ('ar', 'en')),
  failures int not null default 0,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists native_push_tokens_user on public.native_push_tokens(user_id);
alter table public.native_push_tokens enable row level security;

create table if not exists public.account_deletion_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  reason text check (reason is null or length(reason) <= 500),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
alter table public.account_deletion_requests enable row level security;
