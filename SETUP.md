# PrintDrop — Setup Guide

*(On Windows PowerShell, use `npm.cmd` if `npm.ps1` is blocked by execution policy.)*

## 1. Install & Build

```powershell
npm.cmd install
npm.cmd run build
```

A new PrintDrop instance starts **completely empty** (no demo shop, no sample jobs).
Open `/register` to create your own shop owner account, then complete the 3-step onboarding (shop details, prices, printer & QR).

---

## 2. Making the QR Code Open on ANY Phone (Mobile Data or Any Wi-Fi)

### One Command (Free Cloudflare Quick Tunnel — No Account Needed)

```powershell
npm.cmd run share
```

1. Automatically downloads `cloudflared.exe` into `./tools/` on first run (ignored by Git).
2. Opens a public `https://xxxx.trycloudflare.com` tunnel pointing to `http://localhost:3000`.
3. Writes `NEXT_PUBLIC_APP_URL=https://xxxx.trycloudflare.com` into `apps/web/.env.local` and starts PrintDrop.
4. Prints both the **public address** to open Settings on and **`PRINTDROP_WEB_URL=...`** for the print agent.

> **When the tunnel is closed:** A free Cloudflare quick tunnel works **only while this laptop and the `npm.cmd run share` command stay running**, and its `https://xxxx.trycloudflare.com` address changes **every time** you restart it. Reprint/re-download your counter sign after restarting. For a permanent fixed address later, switch to a named Cloudflare Tunnel with your own domain or dedicated cloud hosting.

The QR code encodes `<public address>/s/<shop slug>` using this priority order:

1. **"Public address"** saved by the owner in **Dashboard → Settings**
2. `NEXT_PUBLIC_APP_URL`, if it is **public** (not `localhost`, `127.0.0.1`, `192.168.x.x`, `10.x`)
3. Current browser origin, if it is **public**

### Alternative: Same Wi-Fi Testing (LAN Address)

1. Connect your laptop and your phone to the **same Wi-Fi network**.
2. Start the server bound to all network interfaces:
   ```powershell
   npm.cmd run dev:lan
   ```
   The terminal prints your laptop's LAN address, e.g.:
   ```text
   Phone / Wi-Fi URL : http://192.168.1.5:3000
   Set in .env.local : NEXT_PUBLIC_APP_URL=http://192.168.1.5:3000
   ```
3. Copy that line into `apps/web/.env.local` (create the file if needed), then **stop and re-run** `npm.cmd run dev:lan`.
4. **Windows Firewall (allow port 3000 on Private Wi-Fi)** — run PowerShell **as Administrator** once:
   ```powershell
   New-NetFirewallRule -DisplayName "PrintDrop Dev 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```
5. Open **Dashboard → Settings** on your laptop. The localhost warning disappears, and scanning the QR on your phone opens `/s/<your-shop-slug>` right away.

### Option (b) — Deploying to Vercel (Works on Any Phone / 4G)

1. Create a Supabase project at https://supabase.com and run these SQL files in **SQL Editor** in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_storage.sql`
   - `supabase/migrations/0003_cleanup_schedule.sql`
   - `supabase/migrations/0004_owner_onboarding.sql`
   *(Optional dev-only sample shop: `supabase/seed.sql` — do NOT run this for real shops.)*
2. Push this repo to GitHub, then import it in https://vercel.com:
   - Set **Root Directory** to `apps/web`.
   - Framework Preset: **Next.js**.
3. Add these **Environment Variables** in Vercel Project Settings:
   - `NEXT_PUBLIC_APP_URL` → your live URL, e.g. `https://your-printdrop.vercel.app` (no trailing slash)
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(Server only — never prefix with `NEXT_PUBLIC_`)*
   - `CRON_SECRET` *(any random 32+ character string)*
4. Click **Deploy** (redeploy once after first saving `NEXT_PUBLIC_APP_URL` so the QR uses the live HTTPS URL).
5. Open `https://your-printdrop.vercel.app/register`, create your shop, finish onboarding, and download your printable A5 counter sign!

### Option (c) — Print Agent (`PRINTDROP_WEB_URL`)

On the shop's Windows PC, create `apps/print-agent/.env.local` and set `PRINTDROP_WEB_URL` to the **exact same address** customers scan (your LAN URL for local testing, or your Vercel HTTPS URL in production):

```env
PRINTDROP_WEB_URL=https://your-printdrop.vercel.app
PRINT_AGENT_KEY=<key generated in Dashboard -> Settings>
PRINTER_NAME=
PRINT_AGENT_DRY_RUN=false
```

- Leave `PRINTER_NAME` blank to use the Windows default printer, or enter the exact name from **Settings → Bluetooth & devices → Printers & scanners**.
- Test without a physical printer using `PRINT_AGENT_DRY_RUN=true` and:
  ```powershell
  npm.cmd run agent:dry
  ```
  Output PDFs are saved in `apps/print-agent/dry-run-output/`.
- Run on a real shop printer:
  ```powershell
  npm.cmd run dev:agent
  ```
- **Auto-start with Windows**: press `Win+R`, run `shell:startup`, and add a `.bat` file that runs:
  ```bat
  cd /d C:\path\to\scanners
  npm.cmd run start --workspace=@printdrop/print-agent
  ```

---

## 3. Razorpay Online Payments (UPI & Cards)

1. Run migration `supabase/migrations/0006_razorpay_payments.sql` (adds `payment_method`, `payment_status`, `razorpay_order_id`, `razorpay_payment_id`, `amount_paise` — keeps the 6 job statuses unchanged).
2. Add your **test or live keys** to `apps/web/.env.local` (and Vercel Environment Variables):
   ```env
   RAZORPAY_KEY_ID=rzp_test_...
   NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   RAZORPAY_WEBHOOK_SECRET=...
   ```
3. In Razorpay Dashboard → **Webhooks**, add:
   - URL: `https://<your-domain>/api/razorpay/webhook`
   - Events: `payment.captured`, `order.paid`, `payment.failed`
   - Secret: exact same value as `RAZORPAY_WEBHOOK_SECRET`
4. In PrintDrop **Dashboard → Settings → Payments**, switch on **Accept online payment** (and optionally keep **Pay at counter** on or off).
5. Unpaid or failed online jobs **never** enter the owner queue or print agent and are purged automatically after 30 minutes by `POST /api/cron/cleanup`.
