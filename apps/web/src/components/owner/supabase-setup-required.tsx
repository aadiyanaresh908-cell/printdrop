import { AlertTriangle, Printer } from "lucide-react";
import { t } from "@printdrop/shared";
import { Card } from "@/components/ui";

const REQUIRED_VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

export function SupabaseSetupRequired() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-4 py-12">
      <Card elevated className="flex w-full max-w-lg flex-col gap-5 p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-petrol text-ivory">
            <Printer className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-heading text-lg font-bold text-petrol">{t("brand.name")}</p>
            <p className="text-xs text-espresso-muted">Production setup required</p>
          </div>
        </div>

        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] border border-warning-fg/25 bg-warning-bg px-4 py-3 text-sm text-warning-fg"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Supabase environment variables are missing. Production mode disables local
            storage so customer files and shop records stay safe in Supabase.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-espresso">
            Add these Environment Variables in Vercel and redeploy:
          </p>
          <ul className="flex flex-col gap-1.5 rounded-[12px] border border-border-warm bg-ivory p-4 text-xs font-mono text-petrol">
            {REQUIRED_VARS.map((v) => (
              <li key={v}>{v}</li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-espresso-muted">
          See <code>DEPLOY.md</code> in the repository root for the full Supabase, Vercel,
          and Razorpay checklist.
        </p>
      </Card>
    </main>
  );
}
