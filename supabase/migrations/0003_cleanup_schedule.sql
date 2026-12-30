-- =============================================================================
-- PrintDrop Migration 0003: Cleanup Helper & Schedule Reference
-- =============================================================================

-- Returns jobs whose files have passed expires_at and still need storage deletion.
create or replace function public.list_expired_job_files(p_limit integer default 200)
returns table (
  id uuid,
  shop_id uuid,
  file_path text
)
language sql
security definer
stable
set search_path = public
as $$
  select j.id, j.shop_id, j.file_path
  from public.print_jobs j
  where j.file_path is not null
    and j.expires_at < now()
  order by j.expires_at asc
  limit greatest(1, least(p_limit, 500));
$$;

revoke all on function public.list_expired_job_files(integer) from public, anon, authenticated;
grant execute on function public.list_expired_job_files(integer) to service_role;

-- Schedule note:
-- Trigger the cleanup Edge Function (`supabase/functions/cleanup-expired-jobs`)
-- or `POST /api/cron/cleanup` (with Authorization: Bearer <CRON_SECRET>)
-- every 15 minutes via Supabase Scheduled Functions / pg_cron + pg_net:
--
--   select cron.schedule(
--     'printdrop-cleanup-expired-files',
--     '*/15 * * * *',
--     $$
--       select net.http_post(
--         url := 'https://<PROJECT_REF>.supabase.co/functions/v1/cleanup-expired-jobs',
--         headers := jsonb_build_object(
--           'Content-Type', 'application/json',
--           'Authorization', 'Bearer <CRON_SECRET>'
--         ),
--         body := '{}'::jsonb
--       );
--     $$
--   );
