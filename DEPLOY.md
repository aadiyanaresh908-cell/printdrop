# PrintDrop — Netlify + Supabase Live Deployment Guide

Customers scan your counter QR from **any phone on any network** (mobile data, slow 4G, weak Wi-Fi) and upload directly through the built-in PrintDrop page (`/s/<shop-slug>`).

---

## 1. Set Up Supabase

1. Create a project at https://supabase.com.
2. In **SQL Editor**, run **every file** in `supabase/migrations/` in exact order:
   - `0001_initial_schema.sql`
   - `0002_rls_and_storage.sql`
   - `0003_cleanup_schedule.sql`
   - `0004_owner_onboarding.sql`
   - `0005_shop_public_url.sql`
   - `0006_razorpay_payments.sql`
   - `0007_idempotency_key.sql`
   *(Do NOT run `seed.sql` on production.)*
3. In **Storage**, verify the bucket **`print-jobs`** exists and is set to **Private** (25 MB max, allowed MIME types: `application/pdf`, `image/jpeg`, `image/png`).
   - Uploads go directly from the phone browser to Supabase Storage via signed URLs — never through a Netlify function body.
4. In **Authentication → Providers → Email**, **turn OFF `"Confirm email"`** for now so shopkeepers can sign in right after registering.
5. In **Authentication → URL Configuration**:
   - **Site URL**: `https://your-site.netlify.app`
   - **Redirect URLs**: `https://your-site.netlify.app/**`

---

## 2. Deploy to Netlify

`netlify.toml` is already configured at the repo root (`build: npm run build --workspace=@printdrop/shared && npm run build -w apps/web`, `NODE_VERSION = 20`, `@netlify/plugin-nextjs`).

1. Push this repo to GitHub (confirm `.env.local`, `node_modules/`, and `.next/` stay gitignored).
2. In Netlify → **Add new site → Import an existing project**, pick this repo.
3. Add these exact **Environment Variable names** under **Site configuration → Environment variables**:

   **Required:**
   - `NEXT_PUBLIC_APP_URL` *(e.g. `https://your-site.netlify.app`, no trailing slash)*
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(server only — never prefix with `NEXT_PUBLIC_`)*
   - `CRON_SECRET` *(any random 32+ character string)*
   - `AGENT_JWT_SECRET` *(any random 32+ character string)*

   **Optional (Razorpay Online Payments — UPI, GPay, PhonePe, Cards):**
   - `RAZORPAY_KEY_ID`
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID`
   - `RAZORPAY_KEY_SECRET`
   - `RAZORPAY_WEBHOOK_SECRET`

4. Click **Deploy site** (redeploy once after adding/changing env vars).
5. Open **`https://your-site.netlify.app/setup-check`** to confirm every required check shows a green tick!

---

## 3. Razorpay Webhook (If Using Online Payments)

In Razorpay Dashboard → **Settings → Webhooks**:
- **URL**: `https://your-site.netlify.app/api/razorpay/webhook`
- **Secret**: exact same value as `RAZORPAY_WEBHOOK_SECRET`
- **Events**: `payment.captured`, `order.paid`, `payment.failed`

---

## 4. Shop Windows Print Agent

Create `apps/print-agent/.env.local` on the shop PC:

```env
PRINTDROP_WEB_URL=https://your-site.netlify.app
PRINT_AGENT_KEY=<key generated in Dashboard -> Settings>
PRINTER_NAME=
PRINT_AGENT_DRY_RUN=false
```

Start with `npm.cmd run dev:agent` (or `npm.cmd run agent:dry` to test PDF output in `apps/print-agent/dry-run-output/`).

---

## 5. Run the Live Smoke Test

```powershell
npm.cmd run smoke -- https://your-site.netlify.app
```

Checks `/`, `/login`, `/register`, `/setup-check`, `/s/non-existent-shop`, and `/api/health` and prints PASS/FAIL for each.
