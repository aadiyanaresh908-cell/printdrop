"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Printer,
  RefreshCw,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import {
  formatINR,
  t,
  type PrintJobRecord,
  type TodaySummary,
} from "@printdrop/shared";
import { Badge, Button, Card, Input, Modal, Skeleton, StatusChip } from "@/components/ui";
import { OwnerShell } from "@/components/owner/owner-shell";

interface DashboardShopMeta {
  id: string;
  slug: string;
  name: string;
  bwPricePaise: number;
  colorPricePaise: number;
  duplexDiscountPaisePerSheet: number;
  printerName: string;
  agentOnline: boolean;
  agentLastSeenAt: string | null;
}

function formatWaitingTime(createdAtIso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - Date.parse(createdAtIso)) / 60000));
  if (diffMin < 1) return t("common.justNow");
  if (diffMin < 60) return t("common.minutesAgo", { count: diffMin });
  return t("common.hoursAgo", { count: Math.floor(diffMin / 60) });
}

function playSoftChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch {
    // Autoplay blocked before first user gesture
  }
}

function ChaiIllustration() {
  return (
    <svg
      width="96"
      height="96"
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      className="mx-auto"
    >
      <circle cx="48" cy="52" r="36" fill="#EAD6C0" opacity="0.6" />
      <path d="M36 22C36 18 40 16 40 12" stroke="#C99B6D" strokeWidth="3" strokeLinecap="round" />
      <path d="M48 20C48 16 52 14 52 10" stroke="#C99B6D" strokeWidth="3" strokeLinecap="round" />
      <path d="M60 22C60 18 64 16 64 12" stroke="#C99B6D" strokeWidth="3" strokeLinecap="round" />
      <path
        d="M28 34H68L63 66C62.2 70.5 58.2 74 53.6 74H42.4C37.8 74 33.8 70.5 33 66L28 34Z"
        fill="#FAF6F2"
        stroke="#1B3848"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M31 44H65L63.5 55H32.5L31 44Z" fill="#C99B6D" />
      <ellipse cx="48" cy="76" rx="26" ry="5" fill="#1B3848" opacity="0.16" />
    </svg>
  );
}

export function DashboardView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "history" ? "history" : "queue";

  const [activeTab, setActiveTab] = React.useState<"queue" | "history">(initialTab);
  const [shop, setShop] = React.useState<DashboardShopMeta | null>(null);
  const [jobs, setJobs] = React.useState<PrintJobRecord[]>([]);
  const [summary, setSummary] = React.useState<TodaySummary | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busyJobId, setBusyJobId] = React.useState<string | null>(null);
  const [muted, setMuted] = React.useState(false);

  const [rejectTarget, setRejectTarget] = React.useState<PrintJobRecord | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");

  const [previewTarget, setPreviewTarget] = React.useState<{
    job: PrintJobRecord;
    url: string | null;
    loading: boolean;
  } | null>(null);

  const knownIdsRef = React.useRef<Set<string> | null>(null);

  const fetchQueue = React.useCallback(async () => {
    try {
      const res = await fetch("/api/owner/jobs", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) {
        setError(t("errors.generic"));
        setLoading(false);
        return;
      }
      const data = (await res.json()) as {
        shop: DashboardShopMeta;
        jobs: PrintJobRecord[];
        summary: TodaySummary;
      };
      const newIds = new Set(data.jobs.map((j) => j.id));
      if (knownIdsRef.current !== null && !muted) {
        const hasNewArrival = data.jobs.some(
          (j) => j.status === "new" && !knownIdsRef.current!.has(j.id)
        );
        if (hasNewArrival) playSoftChime();
      }
      knownIdsRef.current = newIds;

      setShop(data.shop);
      setJobs(data.jobs);
      setSummary(data.summary);
      setError(null);
      setLoading(false);
    } catch {
      setError(t("errors.network"));
      setLoading(false);
    }
  }, [muted, router]);

  React.useEffect(() => {
    void fetchQueue();
    const timer = window.setInterval(() => {
      void fetchQueue();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [fetchQueue]);

  async function runAction(
    jobId: string,
    payload:
      | { action: "approve" }
      | { action: "reject"; reason: string }
      | { action: "retry" }
      | { action: "mark_done" }
  ) {
    setBusyJobId(jobId);
    setError(null);
    try {
      const res = await fetch(`/api/owner/jobs/${jobId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setError(data.message || t("errors.generic"));
      }
      await fetchQueue();
    } catch {
      setError(t("errors.network"));
    } finally {
      setBusyJobId(null);
    }
  }

  async function handleRefund(job: PrintJobRecord) {
    setBusyJobId(job.id);
    setError(null);
    try {
      const res = await fetch(`/api/owner/jobs/${job.id}/refund`, { method: "POST" });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setError(data.message || t("errors.generic"));
      }
      await fetchQueue();
    } catch {
      setError(t("errors.network"));
    } finally {
      setBusyJobId(null);
    }
  }

  async function openPreview(job: PrintJobRecord) {
    setPreviewTarget({ job, url: null, loading: true });
    try {
      const res = await fetch(`/api/owner/jobs/${job.id}/preview`, { cache: "no-store" });
      const data = (await res.json()) as { url?: string };
      setPreviewTarget({ job, url: res.ok && data.url ? data.url : null, loading: false });
    } catch {
      setPreviewTarget({ job, url: null, loading: false });
    }
  }

  const visibleJobs = React.useMemo(() => {
    if (activeTab === "history") {
      return jobs.filter((j) => j.status === "done" || j.status === "rejected");
    }
    return jobs.filter((j) => j.status !== "done" && j.status !== "rejected");
  }, [activeTab, jobs]);

  return (
    <OwnerShell
      shopName={shop?.name ?? t("brand.name")}
      agentOnline={shop?.agentOnline ?? false}
      activeNav={activeTab}
      onSelectSection={setActiveTab}
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        {/* Top row: page title + sound mute toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-heading text-2xl font-bold text-petrol sm:text-3xl">
            {activeTab === "history" ? t("owner.nav.history") : t("owner.queue.title")}
          </h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? t("owner.sound.unmute") : t("owner.sound.mute")}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[12px] border border-border-warm bg-surface px-3.5 text-xs font-semibold text-espresso shadow-warm-sm transition-colors duration-200 hover:bg-surface-muted"
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-espresso-muted" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4 text-petrol" aria-hidden="true" />
              )}
              <span>{muted ? t("owner.sound.muted") : t("owner.sound.enabled")}</span>
            </button>
            <Button variant="outline" onClick={() => void fetchQueue()} className="min-h-10 px-3.5">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* 3 Summary Cards */}
        <section aria-label={t("owner.summary.title")} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-espresso-muted">
              {t("owner.summary.jobsLabel")}
            </span>
            <span className="font-heading text-3xl font-bold text-petrol">
              {summary ? summary.totalJobs : "—"}
            </span>
          </Card>
          <Card className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-espresso-muted">
              {t("owner.summary.pagesLabel")}
            </span>
            <span className="font-heading text-3xl font-bold text-petrol">
              {summary ? summary.pagesPrinted : "—"}
            </span>
          </Card>
          <Card className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-espresso-muted">
              {t("owner.summary.amountLabel")}
            </span>
            <span className="font-heading text-3xl font-bold text-petrol">
              {summary ? formatINR(summary.totalAmountPaise) : "—"}
            </span>
          </Card>
        </section>

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-[14px] border border-danger-fg/20 bg-danger-bg px-4 py-3 text-sm text-danger-fg"
          >
            <span>{error}</span>
            <Button variant="ghost" onClick={() => setError(null)} className="min-h-8 px-2 text-danger-fg">
              {t("common.close")}
            </Button>
          </div>
        )}

        {/* Queue / History List */}
        {loading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : visibleJobs.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 py-14 text-center">
            <ChaiIllustration />
            <h2 className="font-heading text-xl font-bold text-petrol">
              {t("owner.queue.emptyTitle")}
            </h2>
            <p className="max-w-sm text-sm text-espresso-muted">
              {t("owner.queue.emptyBody")}
            </p>
          </Card>
        ) : (
          <div className="flex flex-col gap-3.5">
            {visibleJobs.map((job) => (
              <Card key={job.id} elevated className="animate-gentle-pop flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <span className="inline-flex min-w-[74px] items-center justify-center rounded-[14px] bg-petrol px-3 py-2.5 font-heading text-2xl font-bold text-ivory shadow-warm-sm">
                      {job.jobCode}
                    </span>
                    <div className="min-w-0">
                      <p className="font-heading text-base font-bold text-espresso">
                        {job.customerName || t("owner.queue.walkIn")}
                      </p>
                      <p className="truncate text-sm text-espresso-muted">
                        {job.originalFilename}
                      </p>
                      {job.customerNote && (
                        <p className="mt-0.5 text-xs font-medium text-petrol">
                          {job.customerNote}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <span className="text-xs font-medium text-espresso-muted">
                        {formatWaitingTime(job.createdAt)}
                      </span>
                      {job.paymentStatus === "paid" ? (
                        <Badge tone="success">
                          {t("customer.paymentPaidChip", {
                            amount: formatINR(job.amountPaise || job.totalPricePaise),
                          })}
                        </Badge>
                      ) : job.paymentStatus === "refunded" ? (
                        <Badge tone="neutral">{t("customer.paymentRefundedBadge")}</Badge>
                      ) : (
                        <Badge tone="neutral">{t("customer.payCounterOption")}</Badge>
                      )}
                      <StatusChip status={job.status} />
                    </div>
                    <span className="font-heading text-xl font-bold text-petrol">
                      {formatINR(job.totalPricePaise)}
                    </span>
                  </div>
                </div>

                {/* Settings chips */}
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">
                    {job.selectedPageCount}/{job.pageCount}p ({job.pageRange})
                  </Badge>
                  <Badge tone={job.colorMode === "color" ? "camel" : "neutral"}>
                    {job.colorMode === "bw" ? t("common.bw") : t("common.color")}
                  </Badge>
                  <Badge tone="neutral">
                    {job.duplex ? t("common.doubleSided") : t("common.singleSided")}
                  </Badge>
                  <Badge tone="neutral">×{job.copies}</Badge>
                </div>

                {job.status === "failed" && job.errorMessage && (
                  <div className="flex items-start gap-2 rounded-[12px] bg-danger-bg px-3.5 py-2.5 text-sm text-danger-fg">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{job.errorMessage}</span>
                  </div>
                )}

                {job.status === "rejected" && job.rejectReason && (
                  <p className="text-xs text-espresso-muted">{job.rejectReason}</p>
                )}

                <div className="flex flex-wrap items-center gap-2.5 border-t border-border-warm pt-3">
                  {job.hasFile && (
                    <Button variant="outline" onClick={() => void openPreview(job)}>
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      <span>{t("owner.queue.previewBtn")}</span>
                    </Button>
                  )}

                  {job.status === "new" && (
                    <>
                      <Button
                        variant="danger"
                        disabled={busyJobId === job.id}
                        onClick={() => {
                          setRejectTarget(job);
                          setRejectReason("");
                        }}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>{t("owner.queue.rejectBtn")}</span>
                      </Button>
                      <Button
                        isLoading={busyJobId === job.id}
                        onClick={() => void runAction(job.id, { action: "approve" })}
                      >
                        <Printer className="h-4 w-4" aria-hidden="true" />
                        <span>{t("owner.queue.approveBtn")}</span>
                      </Button>
                      {shop && !shop.agentOnline && (
                        <span className="flex items-center gap-1.5 text-xs font-medium text-warning-fg">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {t("owner.agent.offlineApproveWarning")}
                        </span>
                      )}
                    </>
                  )}

                  {job.status === "failed" && (
                    <Button
                      isLoading={busyJobId === job.id}
                      onClick={() => void runAction(job.id, { action: "retry" })}
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>{t("owner.queue.retryBtn")}</span>
                    </Button>
                  )}

                  {(job.status === "approved" ||
                    job.status === "printing" ||
                    job.status === "failed") && (
                    <Button
                      variant="secondary"
                      disabled={busyJobId === job.id}
                      onClick={() => void runAction(job.id, { action: "mark_done" })}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>{t("owner.queue.markDoneBtn")}</span>
                    </Button>
                  )}

                  {job.paymentMethod === "online" &&
                    job.paymentStatus === "paid" &&
                    (job.status === "rejected" || job.status === "failed") && (
                      <Button
                        variant="danger"
                        isLoading={busyJobId === job.id}
                        onClick={() => void handleRefund(job)}
                      >
                        {busyJobId === job.id
                          ? t("owner.queue.refunding")
                          : t("owner.queue.refundBtn")}
                      </Button>
                    )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Reject modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={
          rejectTarget
            ? t("owner.queue.rejectDialogTitle", { code: rejectTarget.jobCode })
            : ""
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-espresso-muted">{t("owner.queue.rejectDialogBody")}</p>
          <Input
            label={t("owner.queue.rejectReasonLabel")}
            placeholder={t("owner.queue.rejectReasonPlaceholder")}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            maxLength={200}
          />
          <div className="flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={!rejectReason.trim()}
              onClick={() => {
                if (!rejectTarget) return;
                const targetId = rejectTarget.id;
                const reason = rejectReason.trim();
                setRejectTarget(null);
                void runAction(targetId, { action: "reject", reason });
              }}
            >
              {t("owner.queue.rejectConfirmBtn")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Preview modal */}
      <Modal
        open={Boolean(previewTarget)}
        onClose={() => setPreviewTarget(null)}
        title={
          previewTarget
            ? t("owner.queue.previewTitle", { code: previewTarget.job.jobCode })
            : ""
        }
        className="max-w-3xl"
      >
        {previewTarget?.loading ? (
          <p className="py-8 text-center text-sm text-espresso-muted">
            {t("owner.queue.previewLoading")}
          </p>
        ) : previewTarget?.url ? (
          previewTarget.job.mimeType === "application/pdf" ? (
            <iframe
              src={previewTarget.url}
              title={previewTarget.job.originalFilename}
              className="h-[65vh] w-full rounded-[12px] border border-border-warm bg-ivory"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewTarget.url}
              alt={previewTarget.job.originalFilename}
              className="max-h-[65vh] w-full rounded-[12px] bg-ivory object-contain"
            />
          )
        ) : (
          <p className="py-8 text-center text-sm text-espresso-muted">
            {t("owner.queue.previewDeleted")}
          </p>
        )}
      </Modal>
    </OwnerShell>
  );
}
