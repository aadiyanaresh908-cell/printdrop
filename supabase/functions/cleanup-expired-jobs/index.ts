// Supabase Edge Function safety-net cleanup (deletes expired files from Storage).
// Deploy with: supabase functions deploy cleanup-expired-jobs
// Trigger via pg_cron or POST /api/cron/cleanup.

// @ts-nocheck — runs in Deno runtime on Supabase Edge Functions
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const { data: expired } = await supabase.rpc("list_expired_job_files", {
    p_limit: 200,
  });

  const rows = expired ?? [];
  let deletedCount = 0;

  for (const row of rows) {
    if (!row.file_path) continue;
    await supabase.storage.from("print-jobs").remove([row.file_path]);
    await supabase
      .from("print_jobs")
      .update({ file_path: null, file_deleted_at: new Date().toISOString() })
      .eq("id", row.id);
    deletedCount += 1;
  }

  return new Response(JSON.stringify({ ok: true, deletedCount }), {
    headers: { "Content-Type": "application/json" },
  });
});
