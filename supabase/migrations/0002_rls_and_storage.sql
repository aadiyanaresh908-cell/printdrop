-- =============================================================================
-- PrintDrop Migration 0002: Strict RLS Policies, Customer RPC, Private Bucket
-- =============================================================================

alter table public.shops enable row level security;
alter table public.shop_agents enable row level security;
alter table public.shop_daily_counters enable row level security;
alter table public.print_jobs enable row level security;

-- 1. SHOPS
-- Public/anon reads go through server API / RPCs with explicit safe columns.
-- Owners can read & update ONLY their own shop.
create policy "owners_select_own_shop"
  on public.shops
  for select
  to authenticated
  using (owner_user_id = auth.uid());

create policy "owners_update_own_shop"
  on public.shops
  for update
  to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());

-- 2. SHOP AGENTS
-- Owners can read safe metadata (never agent_key_hash directly via client; handled by server API).
-- No anon access whatsoever.
create policy "owners_select_own_agent"
  on public.shop_agents
  for select
  to authenticated
  using (
    exists (
      select 1 from public.shops s
      where s.id = shop_agents.shop_id
        and s.owner_user_id = auth.uid()
    )
  );

-- 3. SHOP DAILY COUNTERS
-- Server/service_role only (via next_job_code RPC). No client policies.

-- 4. PRINT JOBS
-- Anonymous users:
--   * CANNOT list, select, update, or delete any job.
--   * Can only insert a 'new' job for an active shop (note: API uses service_role
--     after validating file magic bytes, size, page count, and recomputing price).
create policy "anon_insert_new_job_for_active_shop"
  on public.print_jobs
  for insert
  to anon
  with check (
    status = 'new'
    and exists (
      select 1 from public.shops s
      where s.id = print_jobs.shop_id
        and s.is_active = true
    )
  );

-- Owners can read and update ONLY jobs belonging to their own shop.
create policy "owners_select_own_jobs"
  on public.print_jobs
  for select
  to authenticated
  using (
    exists (
      select 1 from public.shops s
      where s.id = print_jobs.shop_id
        and s.owner_user_id = auth.uid()
    )
  );

create policy "owners_update_own_jobs"
  on public.print_jobs
  for update
  to authenticated
  using (
    exists (
      select 1 from public.shops s
      where s.id = print_jobs.shop_id
        and s.owner_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.shops s
      where s.id = print_jobs.shop_id
        and s.owner_user_id = auth.uid()
    )
  );

-- 5. Customer secret-token lookup RPC (returns ONLY that single job's public view)
create or replace function public.get_job_by_token_hash(p_token_hash text)
returns table (
  job_code text,
  shop_name text,
  shop_slug text,
  status public.job_status,
  original_filename text,
  page_count integer,
  selected_page_count integer,
  color_mode public.color_mode,
  duplex boolean,
  page_range text,
  copies integer,
  total_price_paise integer,
  reject_reason text,
  error_message text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
security definer
stable
set search_path = public
as $$
  select
    j.job_code,
    s.name as shop_name,
    s.slug as shop_slug,
    j.status,
    j.original_filename,
    j.page_count,
    j.selected_page_count,
    j.color_mode,
    j.duplex,
    j.page_range,
    j.copies,
    j.total_price_paise,
    j.reject_reason,
    j.error_message,
    j.created_at,
    j.updated_at
  from public.print_jobs j
  join public.shops s on s.id = j.shop_id
  where j.job_token_hash = p_token_hash
  limit 1;
$$;

revoke all on function public.get_job_by_token_hash(text) from public, anon, authenticated;
grant execute on function public.get_job_by_token_hash(text) to service_role;

-- 6. Private Storage Bucket: print-jobs (25 MB limit, PDF/JPG/PNG only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'print-jobs',
  'print-jobs',
  false,
  26214400,
  array['application/pdf', 'image/jpeg', 'image/png']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png'];

-- No public/anon SELECT/DELETE policies on storage.objects for print-jobs.
-- All uploads, previews, downloads, and deletions use short-lived signed URLs
-- or server-side service_role calls.

-- 7. Enable Realtime publication on print_jobs (for owner dashboard)
--    and shop_agents (for live Printer connected/offline indicator).
alter publication supabase_realtime add table public.print_jobs;
alter publication supabase_realtime add table public.shop_agents;
