"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Printer, RefreshCw, XCircle } from "lucide-react";
import { t } from "@printdrop/shared";
import { Button, Card, Skeleton } from "@/components/ui";
import { fetchWithRetry } from "@/lib/net-fetch";

interface HealthCheckItem {
  id: string;
  label: string;
  ok: boolean;
  optional?: boolean;
  detail: string;
  fix?: string;
}

interface HealthResponse {
  ok: boolean;
  timestamp: string;
  summary: { passed: number; total: number };
  checks: HealthCheckItem[];
}

export function SetupCheckView() {
  const [data, setData] = React.useState<HealthResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWithRetry("/api/health", { cache: "no-store" });
      const json = (await res.json()) as HealthResponse;
      setData(json);
    } catch {
      setError("Could not reach /api/health. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="min-h-screen bg-ivory px-4 py-10">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-petrol text-ivory">
              <Printer className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-heading text-2xl font-bold text-petrol">
                {t("brand.name")} Setup Check
              </h1>
              <p className="text-sm text-espresso-muted">
                Live health check (no secrets are ever shown here).
              </p>
            </div>
          </div>

          <Button variant="outline" isLoading={loading} onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Re-check</span>
          </Button>
        </div>

        {loading && !data ? (
          <Card className="flex flex-col gap-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </Card>
        ) : error ? (
          <Card className="border-danger-fg/20 bg-danger-bg text-sm text-danger-fg">
            {error}
          </Card>
        ) : data ? (
          <>
            <Card
              elevated
              className={
                data.ok
                  ? "border-success-fg/25 bg-success-bg text-success-fg"
                  : "border-warning-fg/25 bg-warning-bg text-warning-fg"
              }
            >
              <p className="font-heading text-base font-bold">
                {data.ok
                  ? `All ${data.summary.total} required checks passed!`
                  : `${data.summary.passed} of ${data.summary.total} required checks passed`}
              </p>
              <p className="mt-1 text-xs opacity-90">
                {data.ok
                  ? "Your live PrintDrop site is ready for shopkeepers and customers."
                  : "Fix the red items below, then redeploy or click Re-check."}
              </p>
            </Card>

            <Card elevated className="flex flex-col divide-y divide-border-warm p-0">
              {data.checks.map((check) => (
                <div key={check.id} className="flex items-start gap-3 px-5 py-4">
                  {check.ok ? (
                    <CheckCircle2
                      className="mt-0.5 h-5 w-5 shrink-0 text-success-fg"
                      aria-hidden="true"
                    />
                  ) : (
                    <XCircle
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        check.optional ? "text-espresso-muted" : "text-danger-fg"
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-heading text-sm font-bold text-espresso">
                      {check.label}
                    </p>
                    <p className="text-xs text-espresso-muted">{check.detail}</p>
                    {!check.ok && check.fix && (
                      <p className="mt-1.5 rounded-[8px] bg-ivory px-3 py-2 text-xs font-medium text-petrol">
                        <strong>Fix:</strong> {check.fix}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </Card>
          </>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <Link href="/login">
            <Button variant="secondary">Go to login</Button>
          </Link>
          <Link href="/">
            <Button variant="outline">Back to home</Button>
          </Link>
        </div>
      </div>
    </main>
  );
}
