-- =============================================================================
-- PrintDrop Migration 0006: Razorpay Online Payment Fields
-- Does NOT add any new job statuses (stays strictly: new, approved, printing,
-- done, rejected, failed).
-- =============================================================================

alter table public.shops
  add column if not exists accept_online_payment boolean not null default false,
  add column if not exists accept_pay_at_counter boolean not null default true;

alter table public.print_jobs
  add column if not exists payment_method text not null default 'counter'
    check (payment_method in ('counter', 'online')),
  add column if not exists payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  add column if not exists razorpay_order_id text,
  add column if not exists razorpay_payment_id text,
  add column if not exists amount_paise integer not null default 0 check (amount_paise >= 0);

create index if not exists idx_print_jobs_razorpay_order
  on public.print_jobs (razorpay_order_id)
  where razorpay_order_id is not null;

create index if not exists idx_print_jobs_unpaid_cleanup
  on public.print_jobs (created_at)
  where payment_method = 'online' and payment_status <> 'paid';
