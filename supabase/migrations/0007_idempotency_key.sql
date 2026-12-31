-- =============================================================================
-- PrintDrop Migration 0007: Idempotency key to prevent duplicate job creation
-- =============================================================================

alter table public.print_jobs
  add column if not exists idempotency_key text;

create unique index if not exists idx_print_jobs_shop_idempotency
  on public.print_jobs (shop_id, idempotency_key)
  where idempotency_key is not null;
