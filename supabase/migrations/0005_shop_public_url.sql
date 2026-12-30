-- =============================================================================
-- PrintDrop Migration 0005: Per-shop saved public base URL for QR generation
-- =============================================================================

alter table public.shops
  add column if not exists public_base_url text not null default '';
