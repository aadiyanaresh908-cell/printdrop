-- =============================================================================
-- PrintDrop Migration 0004: Self-serve owner registration & onboarding fields
-- =============================================================================

alter table public.shops
  add column if not exists owner_name text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists address text not null default '',
  add column if not exists onboarding_completed boolean not null default false;

-- Allow an authenticated shop owner to insert ONLY their own shop row
drop policy if exists "owners_insert_own_shop" on public.shops;
create policy "owners_insert_own_shop"
  on public.shops
  for insert
  to authenticated
  with check (owner_user_id = auth.uid());

-- Allow authenticated owners to manage ONLY their own shop's agent metadata
drop policy if exists "owners_upsert_own_agent" on public.shop_agents;
create policy "owners_upsert_own_agent"
  on public.shop_agents
  for all
  to authenticated
  using (
    exists (
      select 1 from public.shops s
      where s.id = shop_agents.shop_id
        and s.owner_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.shops s
      where s.id = shop_agents.shop_id
        and s.owner_user_id = auth.uid()
    )
  );
