"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Printer,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  formatINR,
  getCustomerStage,
  t,
  type CustomerJobView,
} from "@printdrop/shared";
import { Badge, Button, Card, Skeleton, StatusChip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fetchWithRetry } from "@/lib/net-fetch";

export function JobStatusView({ jobId, token }: { jobId: string; token: string }) {
  const [job, setJob] = React.useState<CustomerJobView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [slowNotice, setSlowNotice] = React.useState(false);

  React.useEffect(() => {
    if (!token) {
      setError(t("customer.statusPage.notFoundBody"));
      setLoading(false);
      return;
    }

    let active = true;

    async function fetchStatus() {
      try {
        const res = await fetchWithRetry(
          `/api/jobs/${encodeURIComponent(jobId)}?token=${encodeURIComponent(token)}`,
          { cache: "no-store" },
          {
            timeoutMs: 15_000,
            retries: 2,
            onSlowRetry: () => {
              if (active) setSlowNotice(true);
            },
          }
        );
        if (!active) return;
        setSlowNotice(false);
        if (!res.ok) {
          setError(t("customer.statusPage.notFoundBody"));
          setLoading(false);
          return;
        }
        const data = (await res.json()) as CustomerJobView;
        setJob(data);
        setError(null);
        setLoading(false);
      } catch {
        if (!active) return;
        setSlowNotice(true);
        setError((prev) => prev ?? t("errors.network"));
        setLoading(false);
      }
    }

    void fetchStatus();
    const timer = window.setInterval(() => {
      void fetchStatus();
    }, 3000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [jobId, token]);

  if (loading) {
    return (
      <main className="min-h-screen bg-ivory">
        <div className="h-[64px] w-full bg-petrol" />
        <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-8">
          <Skeleton className="h-56 w-full rounded-[16px]" />
          <Skeleton className="h-32 w-full rounded-[16px]" />
        </div>
      </main>
    );
  }

  if (error || !job) {
    return (
      <main className="min-h-screen bg-ivory">
        <header className="bg-petrol text-ivory shadow-warm-sm">
          <div className="mx-auto flex w-full max-w-lg items-center gap-3 px-4 py-3.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-camel text-espresso">
              <Printer className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="font-heading text-lg font-bold">{t("brand.name")}</p>
          </div>
        </header>
        <div className="mx-auto flex w-full max-w-lg px-4 py-12">
          <Card elevated className="flex w-full flex-col items-center gap-4 py-8 text-center">
            <XCircle className="h-12 w-12 text-danger-fg" aria-hidden="true" />
            <h1 className="font-heading text-xl font-bold text-espresso">
              {t("customer.statusPage.notFoundTitle")}
            </h1>
            <p className="max-w-xs text-sm text-espresso-muted">
              {error ?? t("customer.statusPage.notFoundBody")}
            </p>
            <Link href="/" className="w-full pt-2">
              <Button size="lg" variant="secondary" className="w-full">
                {t("common.back")}
              </Button>
            </Link>
          </Card>
        </div>
      </main>
    );
  }

  const stage = getCustomerStage(job.status);
  const steps = [
    { id: "received", label: t("customer.statusPage.stageReceivedTitle") },
    { id: "printing", label: t("status.printing") },
    { id: "ready", label: t("status.done") },
  ] as const;
  const activeIdx = stage === "ready" ? 2 : stage === "printing" ? 1 : 0;

  return (
    <div className="min-h-screen bg-ivory pb-10">
      <header className="bg-petrol text-ivory shadow-warm-sm">
        <div className="mx-auto flex w-full max-w-lg items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-camel text-espresso">
              <Printer className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="truncate font-heading text-lg font-bold">{job.shopName}</p>
          </div>
          <StatusChip status={job.status} className="shrink-0" />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 pt-6">
        <Card elevated className="animate-gentle-pop flex flex-col items-center gap-4 py-8 text-center">
          <span
            className={cn(
              "inline-flex h-16 w-16 items-center justify-center rounded-full",
              stage === "rejected" || stage === "failed"
                ? "bg-danger-bg text-danger-fg"
                : stage === "printing"
                  ? "bg-warning-bg text-warning-fg"
                  : "bg-success-bg text-success-fg"
            )}
          >
            {stage === "rejected" ? (
              <XCircle className="h-9 w-9" aria-hidden="true" />
            ) : stage === "failed" ? (
              <AlertTriangle className="h-9 w-9" aria-hidden="true" />
            ) : stage === "printing" ? (
              <Printer className="h-8 w-8 animate-pulse" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
            )}
          </span>

          <div>
            <p className="font-heading text-6xl font-bold tracking-tight text-petrol">
              {job.jobCode}
            </p>
            <p className="mt-2 text-sm font-semibold text-espresso">
              {t("customer.showCodePrompt")}
            </p>
            {job.paymentMethod === "online" && job.paymentStatus === "paid" && (
              <div className="mt-2 flex flex-col items-center gap-1">
                <Badge tone="success">
                  {t("customer.paymentPaidChip", {
                    amount: formatINR(job.totalPricePaise),
                  })}
                </Badge>
                <span className="text-xs font-medium text-success-fg">
                  {t("customer.paymentReceivedTitle")}
                </span>
              </div>
            )}
            {job.paymentMethod === "online" && job.paymentStatus === "refunded" && (
              <Badge tone="neutral" className="mt-2">
                {t("customer.paymentRefundedBadge")}
              </Badge>
            )}
          </div>

          <h1 className="font-heading text-lg font-bold text-espresso">
            {stage === "ready"
              ? t("customer.statusPage.stageReadyTitle")
              : stage === "printing"
                ? t("customer.statusPage.stagePrintingTitle")
                : stage === "rejected"
                  ? t("customer.statusPage.stageRejectedTitle")
                  : stage === "failed"
                    ? t("customer.statusPage.stageFailedTitle")
                    : t("customer.statusPage.stageReceivedTitle")}
          </h1>

          <p className="max-w-xs text-sm leading-relaxed text-espresso-muted">
            {stage === "ready"
              ? t("customer.statusPage.stageReadyBody", {
                  code: job.jobCode,
                  total: formatINR(job.totalPricePaise),
                })
              : stage === "printing"
                ? t("customer.statusPage.stagePrintingBody")
                : stage === "rejected"
                  ? t("customer.statusPage.stageRejectedBody", {
                      reason: job.rejectReason || t("errors.generic"),
                    })
                  : stage === "failed"
                    ? t("customer.statusPage.stageFailedBody", { code: job.jobCode })
                    : t("customer.statusPage.stageReceivedBody")}
          </p>

          {(stage === "received" || stage === "printing" || stage === "ready") && (
            <div className="mt-2 grid w-full grid-cols-3 gap-2">
              {steps.map((s, idx) => (
                <div key={s.id} className="flex flex-col items-center gap-1.5">
                  <div
                    className={cn(
                      "h-2 w-full rounded-full transition-colors duration-200",
                      idx < activeIdx
                        ? "bg-petrol"
                        : idx === activeIdx
                          ? stage === "ready"
                            ? "bg-success-fg"
                            : "bg-camel"
                          : "bg-surface-muted"
                    )}
                  />
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      idx <= activeIdx ? "text-espresso" : "text-espresso-muted/70"
                    )}
                  >
                    {s.label}
                  </span>
                </div>
              ))}
            </div>
          )}

          {stage !== "ready" && stage !== "rejected" && (
            <p className="text-xs text-espresso-muted">
              {slowNotice
                ? "Slow connection, still trying..."
                : t("customer.statusPage.liveNote")}
            </p>
          )}
        </Card>

        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-border-warm pb-2.5">
            <h2 className="font-heading text-sm font-bold text-espresso">
              {t("customer.statusPage.summaryTitle")}
            </h2>
            <Badge tone="camel" className="whitespace-nowrap">
              {job.colorMode === "bw" ? t("common.bw") : t("common.color")}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-y-2 text-sm">
            <span className="text-espresso-muted">{t("owner.queue.colFile")}</span>
            <span className="truncate text-right font-medium text-espresso">
              {job.originalFilename}
            </span>
            <span className="text-espresso-muted">{t("owner.queue.colSettings")}</span>
            <span className="text-right font-medium text-espresso">
              {job.selectedPageCount}p × {job.copies} ·{" "}
              {job.duplex ? t("common.doubleSided") : t("common.singleSided")}
            </span>
            <span className="text-espresso-muted">{t("customer.priceBreakdownTotal")}</span>
            <span className="text-right font-heading text-base font-bold text-petrol">
              {formatINR(job.totalPricePaise)}
            </span>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-espresso-muted">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-petrol" aria-hidden="true" />
            <span>{t("brand.privacyBadge")}</span>
          </p>
        </Card>

        <Link href={`/s/${job.shopSlug}`}>
          <Button size="lg" variant="secondary" className="w-full">
            {t("customer.statusPage.sendAnother")}
          </Button>
        </Link>
      </main>
    </div>
  );
}
