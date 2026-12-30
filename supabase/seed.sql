-- =============================================================================
-- PrintDrop Seed Data: One demo shop ("demo-shop")
-- Run AFTER applying migrations 0001 -> 0003.
--
-- After creating an owner user in Supabase Auth (e.g. owner@demo.printdrop.local),
-- link it to this shop with:
--   update public.shops
--   set owner_user_id = '<AUTH_USER_UUID>'
--   where slug = 'demo-shop';
--
-- Generate a print agent key inside Owner Settings -> "Generate new agent key"
-- (it stores only the SHA-256 hash in public.shop_agents).
-- =============================================================================

insert into public.shops (
  slug,
  name,
  bw_price_paise,
  color_price_paise,
  duplex_discount_paise_per_sheet,
  printer_name,
  timezone,
  is_active
)
values (
  'demo-shop',
  'Kaveri Stationery & Print',
  200,   -- ₹2 per B&W page
  1000,  -- ₹10 per Color page
  50,    -- ₹0.50 off per double-sided sheet (2 pages back-to-back)
  '',    -- blank = Windows default printer (override in Owner Settings)
  'Asia/Kolkata',
  true
)
on conflict (slug) do update
set
  name = excluded.name,
  bw_price_paise = excluded.bw_price_paise,
  color_price_paise = excluded.color_price_paise,
  duplex_discount_paise_per_sheet = excluded.duplex_discount_paise_per_sheet,
  is_active = true;
