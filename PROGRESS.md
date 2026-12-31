# PrintDrop — Progress Checkpoint

**Last updated:** 2026-12-30

---

## Completed — Part 1: No Demo Data on Owner Side
- Removed all automatic demo shop / fake job / sample number seeding from `apps/web/src/lib/store.ts` (clean empty `owners: []`, `shops: []`, `jobs: []`). Deleted stale `apps/web/.printdrop-local/`.
- Added self-serve **owner registration `/register`** (`owner name`, `shop name`, auto-generated editable unique `slug` with live `/api/owner/check-slug` check, `phone`, `email`, `password`, `city/address`).
- Added salted `scrypt` password hashing for local owner accounts; Supabase path uses `auth.admin.createUser` + `shops` insert with RLS migration `supabase/migrations/0004_owner_onboarding.sql` (`owners_insert_own_shop`, `owners_upsert_own_agent`).
- Added friendly **3-step onboarding `/onboarding`** (1. Shop details, 2. Prices — empty inputs with neutral grey placeholders only, 3. Printer name & QR code). `/dashboard` redirects new owners to `/onboarding` until completed.
- Removed pre-filled credentials from `/login`, added bidirectional links between `/login` and `/register`.
- Removed `"Open demo shop"` buttons from `/` landing page, shop-not-found page, and job-not-found page.
- Updated empty dashboard state to: `"No jobs yet. Your QR code is ready, put it on the counter!"`.
- Kept `supabase/seed.sql` strictly as an optional dev-only script (never run automatically).

## Completed — Part 2: QR Code That Really Opens on a Phone
- Added `apps/web/src/lib/app-url.ts` + `isLocalhostUrl()` in `@printdrop/shared` — QR codes are generated strictly from `NEXT_PUBLIC_APP_URL + /s/[slug]` (never hard-coded `localhost`).
- In **Settings** (`/dashboard/settings`) and **Onboarding Step 3**, displays the full customer link under the QR with `"Copy link"` button and `"Open on my phone"` hint.
- When `NEXT_PUBLIC_APP_URL` is unset or points to `localhost`/`127.0.0.1`, shows the friendly warning above the QR (`"This QR will not open on phones yet. Phones cannot reach 'localhost'. Set your public address (see below)."`), shows LAN & Vercel instructions, disables **`"Download counter sign"`**, and rejects `GET /api/owner/sign` with HTTP 400.
- Added root script **`npm run dev:lan`** (`scripts/dev-lan.mjs`) which binds `next dev -H 0.0.0.0` and prints the laptop's LAN IPv4 address + `.env.local` snippet.
- Updated `apps/print-agent` to read **`PRINTDROP_WEB_URL`** (with fallback to `PRINTDROP_API_URL`).
- Updated `.env.example` and `SETUP.md` with all three options: (a) same Wi-Fi LAN + Windows Firewall rule, (b) Vercel step-by-step deployment + env vars, (c) setting `PRINTDROP_WEB_URL` in the print agent.
- Added `overflow-x-hidden` on `/s/[shopSlug]` and confirmed `viewport` meta tag is present for mobile phones.

---

## Completed — QR Fix & LAN Auto-Detection
- QR on `/dashboard/settings`, `/onboarding`, and `/dashboard/sign` now **always renders** and **`"Download counter sign"` stays enabled** (even on localhost, with a small laptop-only note).
- Added `public_base_url` column (`supabase/migrations/0005_shop_public_url.sql`), editable **"Public address"** input with **Save** + **"Use this address"** suggestion button + **"Copy link"** button, and green **`"This QR will open on phones."`** banner when non-localhost.
- Implemented exact 4-step QR URL priority order in `apps/web/src/lib/app-url.ts` and `settings-view.tsx`: saved shop address → non-localhost `NEXT_PUBLIC_APP_URL` → non-localhost browser origin → localhost fallback.
- Fixed `scripts/dev-lan.mjs` to filter out VirtualBox/VMware/WSL/Hyper-V/Docker/vEthernet/Loopback/`192.168.56.x`/`172.16-31.x`, prefer Wi-Fi/Ethernet with a default gateway, auto-write `NEXT_PUBLIC_APP_URL` into `apps/web/.env.local`, and remind `"Open this address on your laptop, not localhost."`.
- Documented priority order in `SETUP.md`.

## Completed — Razorpay Online Payments (UPI & Cards)
- Added migration `supabase/migrations/0006_razorpay_payments.sql` (`accept_online_payment`, `accept_pay_at_counter` on `shops`; `payment_method`, `payment_status`, `razorpay_order_id`, `razorpay_payment_id`, `amount_paise` on `print_jobs`). **No new job statuses added.**
- Installed `razorpay` in `@printdrop/web` and built `apps/web/src/lib/razorpay.ts` (HMAC-SHA256 timing-safe verification for Checkout & webhooks).
- Updated `POST /api/jobs` to create a Razorpay order from the **server-computed** price when `paymentMethod === "online"`.
- Added `POST /api/payments/verify`, `POST /api/payments/fail`, `POST /api/razorpay/webhook` (`payment.captured`, `order.paid`, `payment.failed`), and `POST /api/owner/jobs/[id]/refund`.
- Strictly blocked unpaid/failed online jobs from appearing in `listOwnerJobs`, advancing in `transitionJobStatus`, or being picked up by `listApprovedJobsForAgent`.
- Extended `cleanupExpiredFiles()` (`/api/cron/cleanup`) to delete unpaid online jobs (file + row) older than **30 minutes**.
- Added **`"Accept online payment"`** / **`"Pay at counter"`** switches in Settings, **`"Pay ₹X and send"`** + Razorpay Checkout on `/s/[shopSlug]`, **`"Paid ₹X"`** chips + **`"Refund"`** button on `/dashboard`, paid-amount summary calculation, and `"Paid"` / `"Payment received. Thank you!"` on `/job/[id]`.
- Updated `.env.example` and `SETUP.md` with Razorpay test-mode keys & webhook setup.

## Completed — Public Mobile-Data QR (`npm run share` / Cloudflare Quick Tunnel)
- Added `scripts/share.mjs` + root script **`npm run share`**: auto-downloads `cloudflared.exe` into `./tools/` (ignored by `.gitignore`), opens a free `https://xxxx.trycloudflare.com` quick tunnel to `http://localhost:3000`, writes `NEXT_PUBLIC_APP_URL` to `apps/web/.env.local`, starts PrintDrop (`next start` if built, else `next dev`) with the public URL in env, and prints both the public address and `PRINTDROP_WEB_URL`.
- Tightened `isLocalhostUrl()` / added `isPublicUrl()` in `@printdrop/shared` to reject `localhost`, `127.0.0.1`, `0.0.0.0`, `::1`, `*.local`, `192.168.x.x`, `10.x`, and `172.16–31.x`.
- Updated `settings-view.tsx`, `app-url.ts`, `dashboard/sign/page.tsx`, and `GET /api/owner/sign`:
  - Non-public URL shows `"Phones on other networks cannot open this. Run npm run share or set your public address."` and disables `"Download counter sign"`.
  - Public URL shows green `"This QR works on any phone, any internet."`, Copy link button, and a **"Test on my phone"** selectable URL box.
- Added the `"tunnel is closed"` note in `SETUP.md` explaining quick tunnel URL rotation, laptop-on requirement, and permanent hosting options.
- Ordered `/s/[shopSlug]` form-style: Name & phone (optional) → Upload file → Print settings → sticky Live price + Pay/Send bar.
- Hardened `getRequestOrigin()` in `apps/web/src/lib/api-utils.ts` to prefer public `x-forwarded-host`/`host` headers so mobile-data uploads through Cloudflare Tunnel are always same-origin.

## Reverted — Google Form QR Removed, PrintDrop Public-URL QR Restored
- Removed `supabase/migrations/0007_shop_google_form_url.sql`, `NEXT_PUBLIC_GOOGLE_FORM_URL`, `googleFormUrl`, `GOOGLE_FORM_INVALID_MESSAGE`, and `getQrValue()`.
- Restored `<public address>/s/<shop slug>` QR on `/dashboard/settings`, `/onboarding`, `/dashboard/sign`, and `GET /api/owner/sign` while keeping high-scannability `QR_RENDER_OPTIONS` (`errorCorrectionLevel: "M"`, `margin: 4`, Espresso `#2B2523` on plain `#FFFFFF`, `280×280px` screen, `7.76 cm` A5 PDF).
- Priority: saved **"Public address"** on shop record → public `NEXT_PUBLIC_APP_URL` → public browser origin.
- Non-public URLs (`localhost`, `127.0.0.1`, `192.168.x.x`, `10.x`, `172.16–31.x`) show `"Phones on other networks cannot open this. Run npm run share"` and disable `"Download counter sign"`. Public URLs show green `"This QR works on any phone, any internet."`, **Copy link**, and **Open link** buttons.
- Verified `npm.cmd run share` (`scripts/share.mjs`) and updated `SETUP.md` note.

## Completed — Vercel Live Production Readiness
- Verified zero Google Form leftovers anywhere in the codebase.
- Added `VERCEL_PROJECT_PRODUCTION_URL` fallback inside `apps/web/src/lib/app-url.ts` (priority: saved `publicBaseUrl` → `NEXT_PUBLIC_APP_URL` → `VERCEL_PROJECT_PRODUCTION_URL` → public request/browser origin → localhost fallback).
- Kept **`"Download counter sign"`** always enabled (small warning shown only on localhost / private IP, never on a public site).
- Enforced **Supabase-only in production** (`isSupabaseRequired()`, `isSupabaseMissingInProd()`, `shouldUseLocalStore()`): `/api/local-storage/**` returns `404` in production, owners see `<SupabaseSetupRequired />` listing the missing env var names, and customers on `/s/[shopSlug]` see the friendly `"Shop not found"` page with zero technical details.
- Added `apps/web/vercel.json` (Root Directory = `apps/web`, builds `@printdrop/shared` before `@printdrop/web`) and full `DEPLOY.md` (Vercel env vars, Supabase migrations/bucket/Auth URLs, Razorpay webhook URL, `PRINTDROP_WEB_URL`, 6-step mobile-data test).

## Completed — Netlify + Supabase Live Production Hardening
- Added **`netlify.toml`** (monorepo build `npm run build --workspace=@printdrop/shared && npm run build -w apps/web`, publish `apps/web/.next`, `NODE_VERSION = 20`, `@netlify/plugin-nextjs`).
- Added **`GET /api/health`** (env var names only, Supabase reachable, all 4 tables, private `print-jobs` bucket, Auth) and owner-friendly **`/setup-check`** page with green ticks / red crosses + exact fix instructions.
- Added real server error logging and actionable error messages in `POST /api/owner/register`, `POST /api/owner/login` (email confirmation detection), and `POST /api/jobs` (`"The shop owner needs to finish setup"` for customers).
- Added **`apps/web/src/lib/net-fetch.ts`** (`fetchWithRetry` 15s timeout + 3 retries + `"Slow connection, still trying..."`, `uploadFileWithProgress` XHR real progress bar + retries) and global **`<OfflineBanner />`**.
- Added **`idempotencyKey`** (`supabase/migrations/0007_idempotency_key.sql`) to prevent duplicate jobs on double-tap/retry.
- Added graceful manual PDF page-count fallback (never blocks customer if `pdf-lib` fails to read a PDF) and `overflow-x: hidden` for 320px phones.
- Updated **`DEPLOY.md`** (Netlify + Supabase + turn off `"Confirm email"` + Razorpay webhook + `PRINTDROP_WEB_URL`) and added **`scripts/smoke.mjs`** (`npm run smoke -- <url>`).

## Notes
- `git` is not installed on this machine, so git commits could not be executed.
- `scripts/chain-check.mjs` was originally written against `demo-shop`; update or register a shop first before running it against a clean database.
