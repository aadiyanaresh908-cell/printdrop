-- =============================================================================
-- PrintDrop Migration 0001: Initial Schema, State Machine Trigger, Job Counter
-- =============================================================================

create extension if not exists pgcrypto;

-- 1. Job status enum (mirrors packages/shared/src/status.ts)
create type public.job_status as enum (
  'new',
  'approved',
  'printing',
  'done',
  'rejected',
  'failed'
);

create type public.color_mode as enum ('bw', 'color');

-- 2. Shops table
create table public.shops (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$' and char_length(slug) between 2 and 64),
  name text not null check (char_length(name) between 2 and 80),
  owner_user_id uuid references auth.users (id) on delete set null,
  bw_price_paise integer not null default 200 check (bw_price_paise >= 0),
  color_price_paise integer not null default 1000 check (color_price_paise >= 0),
  duplex_discount_paise_per_sheet integer not null default 50 check (duplex_discount_paise_per_sheet >= 0),
  printer_name text not null default '',
  timezone text not null default 'Asia/Kolkata',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Shop print agent credentials & heartbeat (separate table so keys never leak on shop reads)
create table public.shop_agents (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  agent_key_hash text not null unique,
  agent_key_prefix text not null,
  agent_key_last_rotated_at timestamptz not null default now(),
  last_seen_at timestamptz,
  printer_name text not null default '',
  agent_version text not null default '',
  dry_run boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 4. Atomic daily job-code counters per shop
create table public.shop_daily_counters (
  shop_id uuid not null references public.shops (id) on delete cascade,
  counter_date date not null,
  last_number integer not null default 0 check (last_number >= 0),
  primary key (shop_id, counter_date)
);

-- 5. Print jobs table
create table public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  job_code text not null,
  job_date date not null default (now() at time zone 'Asia/Kolkata')::date,
  -- SHA-256 hex digest of the secret URL token returned once to the customer
  job_token_hash text not null unique,
  status public.job_status not null default 'new',

  -- File metadata (path cleared immediately on done / rejected / cleanup)
  file_path text,
  original_filename text not null check (char_length(original_filename) between 1 and 200),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_size_bytes integer not null check (file_size_bytes > 0 and file_size_bytes <= 26214400),
  page_count integer not null check (page_count > 0 and page_count <= 500),
  selected_page_count integer not null check (selected_page_count > 0 and selected_page_count <= 500),

  -- Print settings
  color_mode public.color_mode not null default 'bw',
  duplex boolean not null default false,
  page_range text not null default 'all',
  copies integer not null default 1 check (copies >= 1 and copies <= 100),

  -- Server-computed pricing (integer paise)
  rate_per_page_paise integer not null check (rate_per_page_paise >= 0),
  subtotal_paise integer not null check (subtotal_paise >= 0),
  duplex_discount_paise integer not null default 0 check (duplex_discount_paise >= 0),
  total_price_paise integer not null check (total_price_paise >= 0),

  -- Optional customer info (never logged)
  customer_name text,
  customer_note text,

  -- Operational notes
  reject_reason text,
  error_message text,
  printed_at timestamptz,
  file_deleted_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),

  unique (shop_id, job_date, job_code)
);

create index idx_print_jobs_shop_created on public.print_jobs (shop_id, created_at desc);
create index idx_print_jobs_shop_status on public.print_jobs (shop_id, status);
create index idx_print_jobs_expiry on public.print_jobs (expires_at) where file_path is not null;
create index idx_print_jobs_shop_date on public.print_jobs (shop_id, job_date);

-- 6. Auto-update updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_shops_updated_at
  before update on public.shops
  for each row execute function public.set_updated_at();

create trigger trg_shop_agents_updated_at
  before update on public.shop_agents
  for each row execute function public.set_updated_at();

create trigger trg_print_jobs_updated_at
  before update on public.print_jobs
  for each row execute function public.set_updated_at();

-- 7. Enforce the single source of truth state machine in Postgres
--    Mirrors packages/shared/src/status.ts
create or replace function public.enforce_job_status_transition()
returns trigger
language plpgsql
as $$
begin
  if old.status = new.status then
    return new;
  end if;

  if (old.status = 'new'      and new.status in ('approved', 'rejected')) or
     (old.status = 'approved' and new.status in ('printing', 'failed', 'done')) or
     (old.status = 'printing' and new.status in ('done', 'failed')) or
     (old.status = 'failed'   and new.status in ('approved', 'done')) then
    if new.status = 'done' and new.printed_at is null then
      new.printed_at := now();
    end if;
    if new.status = 'approved' then
      new.error_message := null;
    end if;
    return new;
  end if;

  raise exception 'Invalid status transition from % to %', old.status, new.status
    using errcode = '23514';
end;
$$;

create trigger trg_print_jobs_status_machine
  before update on public.print_jobs
  for each row execute function public.enforce_job_status_transition();

-- 8. Atomic daily job code generator (A-01..A-99, B-01..B-99, resets daily per shop)
create or replace function public.next_job_code(p_shop_id uuid, p_tz text default 'Asia/Kolkata')
returns table (job_code text, job_date date)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date := (now() at time zone p_tz)::date;
  v_num integer;
  v_letter_idx integer;
  v_digit integer;
  v_letter text;
begin
  insert into public.shop_daily_counters (shop_id, counter_date, last_number)
  values (p_shop_id, v_date, 1)
  on conflict (shop_id, counter_date)
  do update set last_number = public.shop_daily_counters.last_number + 1
  returning last_number into v_num;

  v_letter_idx := ((v_num - 1) / 99) % 26;
  v_digit := ((v_num - 1) % 99) + 1;
  v_letter := chr(65 + v_letter_idx);

  return query select v_letter || '-' || lpad(v_digit::text, 2, '0'), v_date;
end;
$$;

-- Restrict next_job_code execution strictly to service_role
revoke all on function public.next_job_code(uuid, text) from public, anon, authenticated;
grant execute on function public.next_job_code(uuid, text) to service_role;
