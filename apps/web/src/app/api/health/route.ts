import { NextResponse } from "next/server";
import { STORAGE_BUCKET_NAME } from "@printdrop/shared";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface HealthCheckItem {
  id: string;
  label: string;
  ok: boolean;
  optional?: boolean;
  detail: string;
  fix?: string;
}

const REQUIRED_ENV_VARS: ReadonlyArray<{ name: string; fix: string }> = [
  {
    name: "NEXT_PUBLIC_SUPABASE_URL",
    fix: "Add your Supabase Project URL in Netlify → Site configuration → Environment variables, then redeploy.",
  },
  {
    name: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    fix: "Add your Supabase anon public key in Netlify environment variables, then redeploy.",
  },
  {
    name: "SUPABASE_SERVICE_ROLE_KEY",
    fix: "Add your Supabase service_role secret key (server only) in Netlify environment variables, then redeploy.",
  },
  {
    name: "NEXT_PUBLIC_APP_URL",
    fix: "Set this to your live HTTPS Netlify URL (e.g. https://your-site.netlify.app) with no trailing slash.",
  },
  {
    name: "CRON_SECRET",
    fix: "Add any random 32+ character string for the cleanup route in Netlify environment variables.",
  },
  {
    name: "AGENT_JWT_SECRET",
    fix: "Add any random 32+ character string in Netlify environment variables.",
  },
];

const OPTIONAL_ENV_VARS: ReadonlyArray<{ name: string; fix: string }> = [
  {
    name: "RAZORPAY_KEY_ID",
    fix: "Only needed if you turn on online payments (UPI/cards).",
  },
  {
    name: "NEXT_PUBLIC_RAZORPAY_KEY_ID",
    fix: "Only needed if you turn on online payments (UPI/cards).",
  },
  {
    name: "RAZORPAY_KEY_SECRET",
    fix: "Only needed if you turn on online payments (UPI/cards).",
  },
  {
    name: "RAZORPAY_WEBHOOK_SECRET",
    fix: "Only needed if you turn on Razorpay webhooks.",
  },
];

const REQUIRED_TABLES = [
  "shops",
  "shop_agents",
  "shop_daily_counters",
  "print_jobs",
] as const;

export async function GET() {
  const checks: HealthCheckItem[] = [];

  // 1. Check required env var presence (NAMES ONLY — never values!)
  for (const item of REQUIRED_ENV_VARS) {
    const val = (process.env[item.name] || "").trim();
    const looksPlaceholder =
      !val || val.includes("YOUR_PROJECT_REF") || val.startsWith("replace-with");
    checks.push({
      id: `env:${item.name}`,
      label: `Environment variable: ${item.name}`,
      ok: !looksPlaceholder,
      detail: !looksPlaceholder ? "Present" : "Missing or placeholder",
      fix: !looksPlaceholder ? undefined : item.fix,
    });
  }

  for (const item of OPTIONAL_ENV_VARS) {
    const val = (process.env[item.name] || "").trim();
    const configured = Boolean(val && !val.includes("replace-with"));
    checks.push({
      id: `opt:${item.name}`,
      label: `Optional (Razorpay): ${item.name}`,
      ok: configured,
      optional: true,
      detail: configured ? "Configured" : "Not set (Pay at counter works without this)",
      fix: configured ? undefined : item.fix,
    });
  }

  // 2. If Supabase credentials are present, check DB reachability, tables, bucket, and Auth
  if (!isSupabaseConfigured()) {
    checks.push({
      id: "supabase:reachable",
      label: "Supabase connection",
      ok: false,
      detail: "Cannot connect because Supabase environment variables are missing.",
      fix: "Add NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY, then redeploy.",
    });
  } else {
    const supabase = getSupabaseAdmin();

    // Reachability check
    const ping = await supabase.from("shops").select("id").limit(1);
    const reachable = !ping.error || !/fetch failed|ENOTFOUND|ECONNREFUSED/i.test(ping.error.message);
    checks.push({
      id: "supabase:reachable",
      label: "Supabase reachable",
      ok: reachable,
      detail: reachable
        ? "Connected to Supabase"
        : `Connection failed: ${ping.error?.message ?? "unknown"}`,
      fix: reachable
        ? undefined
        : "Check NEXT_PUBLIC_SUPABASE_URL and ensure your Supabase project is not paused.",
    });

    // Required tables check
    for (const table of REQUIRED_TABLES) {
      const { error } = await supabase.from(table).select("*").limit(0);
      checks.push({
        id: `table:${table}`,
        label: `Database table: ${table}`,
        ok: !error,
        detail: !error ? "Exists" : `Missing or inaccessible (${error.code ?? "error"})`,
        fix: !error
          ? undefined
          : "Run all SQL files in supabase/migrations/ (0001 through 0007) in order inside Supabase SQL Editor.",
      });
    }

    // Private storage bucket check
    const { data: buckets, error: bucketErr } = await supabase.storage.listBuckets();
    const bucket = buckets?.find((b) => b.id === STORAGE_BUCKET_NAME || b.name === STORAGE_BUCKET_NAME);
    const bucketOk = Boolean(!bucketErr && bucket && bucket.public === false);
    checks.push({
      id: "storage:print-jobs",
      label: `Private storage bucket: ${STORAGE_BUCKET_NAME}`,
      ok: bucketOk,
      detail: bucketErr
        ? `Could not list buckets: ${bucketErr.message}`
        : !bucket
          ? "Bucket does not exist"
          : bucket.public
            ? "Bucket exists, but it is PUBLIC (must be Private!)"
            : "Exists and is Private",
      fix: bucketOk
        ? undefined
        : "Run supabase/migrations/0002_rls_and_storage.sql or create a Private bucket named 'print-jobs' (25 MB limit, PDF/JPG/PNG).",
    });

    // Auth check
    const { error: authErr } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1 });
    checks.push({
      id: "supabase:auth",
      label: "Supabase Auth (owner accounts)",
      ok: !authErr,
      detail: !authErr ? "Working" : `Auth check failed: ${authErr.message}`,
      fix: !authErr
        ? undefined
        : "Double-check SUPABASE_SERVICE_ROLE_KEY matches your Supabase project and is not the anon key.",
    });
  }

  const requiredChecks = checks.filter((c) => !c.optional);
  const ok = requiredChecks.every((c) => c.ok);

  return NextResponse.json(
    {
      ok,
      timestamp: new Date().toISOString(),
      summary: {
        passed: requiredChecks.filter((c) => c.ok).length,
        total: requiredChecks.length,
      },
      checks,
    },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
