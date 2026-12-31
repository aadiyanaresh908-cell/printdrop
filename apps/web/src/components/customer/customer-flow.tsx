"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Minus,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  WifiOff,
} from "lucide-react";
import {
  ALLOWED_EXTENSIONS,
  calculatePrice,
  formatFileSize,
  formatINR,
  MAX_COPIES,
  MAX_FILE_SIZE_MB,
  parsePageRange,
  t,
  type ColorMode,
  type PublicShopConfig,
} from "@printdrop/shared";
import { Button, Card, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { inspectSelectedFile, type InspectedFile } from "@/lib/file-inspector";
import { fetchWithRetry, uploadFileWithProgress } from "@/lib/net-fetch";

interface CustomerFlowProps {
  shop: PublicShopConfig;
}

function formatPagesLabel(count: number): string {
  return count === 1 ? t("common.pageSingle") : t("common.pages", { count });
}

function formatCopiesLabel(count: number): string {
  return count === 1 ? t("common.copySingle") : t("common.copies", { count });
}

function formatSheetsLabel(count: number): string {
  return count === 1
    ? t("customer.sheetCountSingle")
    : t("customer.sheetCount", { count });
}

export function CustomerFlow({ shop }: CustomerFlowProps) {
  const router = useRouter();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = React.useState(false);
  const [isInspecting, setIsInspecting] = React.useState(false);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [inspected, setInspected] = React.useState<InspectedFile | null>(null);

  // Print settings
  const [colorMode, setColorMode] = React.useState<ColorMode>("bw");
  const [duplex, setDuplex] = React.useState(false);
  const [pageRangeInput, setPageRangeInput] = React.useState("all");
  const [copies, setCopies] = React.useState(1);

  // Optional details + breakdown toggle
  const [customerName, setCustomerName] = React.useState("");
  const [customerNote, setCustomerNote] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState<"online" | "counter">(
    shop.acceptOnlinePayment ? "online" : "counter"
  );
  const [showBreakdown, setShowBreakdown] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<number | null>(null);
  const [slowNotice, setSlowNotice] = React.useState(false);
  const [submitLabel, setSubmitLabel] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [manualPageCount, setManualPageCount] = React.useState("");
  const idempotencyKeyRef = React.useRef<string>("");

  const effectivePageCount = React.useMemo(() => {
    if (!inspected) return 0;
    if (inspected.pageCount > 0) return inspected.pageCount;
    const parsed = Number.parseInt(manualPageCount, 10);
    return Number.isInteger(parsed) && parsed > 0 && parsed <= 500 ? parsed : 0;
  }, [inspected, manualPageCount]);

  React.useEffect(() => {
    return () => {
      if (inspected?.isObjectUrl && inspected.thumbnailUrl) {
        URL.revokeObjectURL(inspected.thumbnailUrl);
      }
    };
  }, [inspected]);

  // Reset idempotency key only when the customer changes file or print settings
  React.useEffect(() => {
    idempotencyKeyRef.current = "";
  }, [inspected, colorMode, duplex, pageRangeInput, copies, paymentMethod]);

  const parsedRange = React.useMemo(() => {
    if (!inspected || effectivePageCount < 1) return null;
    return parsePageRange(pageRangeInput, effectivePageCount);
  }, [inspected, effectivePageCount, pageRangeInput]);

  const pageRangeError = React.useMemo(() => {
    if (!parsedRange || parsedRange.ok) return null;
    return t(parsedRange.errorKey, parsedRange.errorParams);
  }, [parsedRange]);

  const priceBreakdown = React.useMemo(() => {
    if (!inspected || !parsedRange || !parsedRange.ok) return null;
    return calculatePrice(
      {
        bwPricePaise: shop.bwPricePaise,
        colorPricePaise: shop.colorPricePaise,
        duplexDiscountPaisePerSheet: shop.duplexDiscountPaisePerSheet,
      },
      {
        selectedPageCount: parsedRange.pages.length,
        colorMode,
        duplex,
        copies,
      }
    );
  }, [shop, inspected, parsedRange, colorMode, duplex, copies]);

  async function handleFileSelect(file: File | undefined | null) {
    if (!file) return;
    setFileError(null);
    setSubmitError(null);
    setIsInspecting(true);

    const result = await inspectSelectedFile(file);
    setIsInspecting(false);

    if (!result.ok) {
      setFileError(t(result.errorKey, result.errorParams));
      return;
    }

    setInspected((prev) => {
      if (prev?.isObjectUrl && prev.thumbnailUrl) {
        URL.revokeObjectURL(prev.thumbnailUrl);
      }
      return result.data;
    });
    setPageRangeInput("all");
    setCopies(1);
    setManualPageCount("");
    setUploadProgress(null);
    setSlowNotice(false);
    setDuplex(result.data.pageCount > 1 ? duplex : false);
  }

  async function loadRazorpayScript(): Promise<boolean> {
    if (typeof window === "undefined") return false;
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) return true;
    return new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  async function handleSend() {
    if (!inspected || !parsedRange?.ok || !priceBreakdown) return;
    setSubmitError(null);
    setSlowNotice(false);
    setUploadProgress(0);
    setIsSubmitting(true);
    setSubmitLabel(t("customer.sendingButton"));

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    }

    const effectivePaymentMethod: "online" | "counter" =
      shop.acceptOnlinePayment && priceBreakdown.totalPaise > 0
        ? paymentMethod
        : "counter";

    try {
      const uploadUrlRes = await fetchWithRetry(
        "/api/upload-url",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shopSlug: shop.slug,
            filename: inspected.displayName,
            contentType: inspected.mimeType,
            sizeBytes: inspected.sizeBytes,
          }),
        },
        {
          timeoutMs: 15_000,
          retries: 3,
          onSlowRetry: () => setSlowNotice(true),
        }
      );
      setSlowNotice(false);

      const uploadUrlData = (await uploadUrlRes.json()) as {
        filePath?: string;
        uploadUrl?: string;
        message?: string;
      };
      if (!uploadUrlRes.ok || !uploadUrlData.uploadUrl || !uploadUrlData.filePath) {
        setSubmitError(uploadUrlData.message || t("errors.generic"));
        setIsSubmitting(false);
        setUploadProgress(null);
        setSubmitLabel(null);
        return;
      }

      setSubmitLabel(t("customer.uploadProgress"));
      await uploadFileWithProgress(
        uploadUrlData.uploadUrl,
        inspected.file,
        inspected.mimeType,
        {
          retries: 3,
          onProgress: (pct) => setUploadProgress(pct),
          onSlowRetry: () => setSlowNotice(true),
        }
      );
      setSlowNotice(false);
      setSubmitLabel(t("customer.sendingButton"));

      const jobRes = await fetchWithRetry(
        "/api/jobs",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shopSlug: shop.slug,
            filePath: uploadUrlData.filePath,
            originalFilename: inspected.displayName,
            settings: {
              colorMode,
              duplex,
              pageRange: parsedRange.normalized,
              copies,
            },
            customerName: customerName.trim(),
            customerNote: customerNote.trim(),
            expectedTotalPaise: priceBreakdown.totalPaise,
            paymentMethod: effectivePaymentMethod,
            idempotencyKey: idempotencyKeyRef.current,
          }),
        },
        {
          timeoutMs: 15_000,
          retries: 3,
          onSlowRetry: () => setSlowNotice(true),
        }
      );
      setSlowNotice(false);

      const jobData = (await jobRes.json()) as {
        id?: string;
        jobCode?: string;
        jobToken?: string;
        paymentMethod?: "online" | "counter";
        razorpayOrderId?: string | null;
        razorpayKeyId?: string | null;
        shopName?: string;
        message?: string;
      };

      if (!jobRes.ok || !jobData.id || !jobData.jobToken) {
        setSubmitError(jobData.message || t("errors.generic"));
        setIsSubmitting(false);
        setSubmitLabel(null);
        return;
      }

      if (
        jobData.paymentMethod === "online" &&
        jobData.razorpayOrderId &&
        jobData.razorpayKeyId
      ) {
        setSubmitLabel(t("customer.paymentOpening"));
        const loaded = await loadRazorpayScript();
        const RazorpayCtor = (
          window as unknown as {
            Razorpay?: new (opts: Record<string, unknown>) => {
              open: () => void;
              on: (event: string, cb: () => void) => void;
            };
          }
        ).Razorpay;

        if (!loaded || !RazorpayCtor) {
          setSubmitError(t("customer.paymentUnavailableError"));
          setIsSubmitting(false);
          setSubmitLabel(null);
          return;
        }

        const rzp = new RazorpayCtor({
          key: jobData.razorpayKeyId,
          amount: priceBreakdown.totalPaise,
          currency: "INR",
          name: jobData.shopName || shop.name,
          description: t("customer.payOnlineOption"),
          order_id: jobData.razorpayOrderId,
          prefill: { name: customerName.trim() || undefined },
          theme: { color: "#1B3848" },
          modal: {
            ondismiss: async () => {
              await fetch("/api/payments/fail", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  jobId: jobData.id,
                  jobToken: jobData.jobToken,
                  razorpayOrderId: jobData.razorpayOrderId,
                }),
              });
              setSubmitError(t("customer.paymentFailedError"));
              setIsSubmitting(false);
              setSubmitLabel(null);
            },
          },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            setSubmitLabel(t("customer.paymentVerifying"));
            const verifyRes = await fetch("/api/payments/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                jobId: jobData.id,
                jobToken: jobData.jobToken,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });
            if (!verifyRes.ok) {
              setSubmitError(t("customer.paymentFailedError"));
              setIsSubmitting(false);
              setSubmitLabel(null);
              return;
            }
            router.push(
              `/job/${jobData.id}?token=${encodeURIComponent(jobData.jobToken!)}`
            );
          },
        });

        rzp.on("payment.failed", async () => {
          await fetch("/api/payments/fail", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              jobId: jobData.id,
              jobToken: jobData.jobToken,
              razorpayOrderId: jobData.razorpayOrderId,
            }),
          });
          setSubmitError(t("customer.paymentFailedError"));
          setIsSubmitting(false);
          setSubmitLabel(null);
        });

        rzp.open();
        return;
      }

      router.push(`/job/${jobData.id}?token=${encodeURIComponent(jobData.jobToken)}`);
    } catch {
      setSubmitError(t("errors.network"));
      setIsSubmitting(false);
      setSubmitLabel(null);
    }
  }

  // 3-step indicator: 1 Upload, 2 Settings, 3 Send
  const currentStep = !inspected ? 1 : parsedRange?.ok ? 2 : 2;
  const steps = [
    { id: 1, label: t("customer.stepUpload") },
    { id: 2, label: t("customer.stepSettings") },
    { id: 3, label: t("customer.stepSend") },
  ] as const;

  return (
    <div className="min-h-screen bg-ivory pb-32">
      <header className="sticky top-0 z-20 bg-petrol text-ivory shadow-warm-sm">
        <div className="mx-auto flex w-full max-w-lg items-center gap-3 px-4 py-3.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-camel text-espresso shadow-warm-sm">
            <Printer className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate font-heading text-lg font-bold leading-tight">
              {shop.name}
            </h1>
            <p className="text-xs text-ivory/80">{t("customer.headerSubtitle")}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pt-4">
        {!shop.agentOnline && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[14px] border border-warning-fg/20 bg-warning-bg px-4 py-3 text-sm text-warning-fg"
          >
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{t("customer.shopOfflineNotice")}</p>
          </div>
        )}

        {/* 3-step indicator: Upload, Settings, Send */}
        <nav aria-label={t("customer.stepLabel", { current: currentStep, total: 3 })} className="flex items-center justify-between px-1 py-1">
          {steps.map((step, idx) => {
            const done = step.id < currentStep || (step.id === 1 && Boolean(inspected));
            const active = step.id === currentStep;
            return (
              <React.Fragment key={step.id}>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex h-7 w-7 items-center justify-center rounded-full font-heading text-xs font-bold transition-colors duration-200",
                      done || active
                        ? "bg-camel text-espresso"
                        : "bg-surface-muted text-espresso-muted"
                    )}
                  >
                    {done ? "✓" : step.id}
                  </span>
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      active || done ? "text-petrol" : "text-espresso-muted"
                    )}
                  >
                    {step.label}
                  </span>
                </div>
                {idx < steps.length - 1 && (
                  <div
                    className={cn(
                      "mx-2 h-0.5 flex-1 rounded-full",
                      done ? "bg-camel" : "bg-border-warm"
                    )}
                  />
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* STEP 1 — NAME & PHONE (Form-style, optional) */}
        <Card elevated className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={`${t("customer.nameLabel")} (${t("common.optional")})`}
              placeholder={t("customer.namePlaceholder")}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              maxLength={80}
              autoComplete="name"
            />
            <Input
              label={`${t("customer.noteLabel")} (${t("common.optional")})`}
              placeholder={t("customer.notePlaceholder")}
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              maxLength={120}
            />
          </div>
        </Card>

        {/* STEP 2 — UPLOAD CARD */}
        <Card elevated className="flex flex-col gap-3.5">
          <input
            ref={fileInputRef}
            id="printdrop-file-input"
            type="file"
            accept={`${ALLOWED_EXTENSIONS.join(",")},application/pdf,image/jpeg,image/png`}
            className="sr-only"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              void handleFileSelect(picked);
            }}
          />

          {isInspecting ? (
            <div role="status" aria-live="polite" className="flex items-center gap-3.5 py-2">
              <Skeleton className="h-20 w-16 shrink-0 rounded-[10px]" />
              <div className="flex flex-1 flex-col gap-2">
                <p className="text-sm font-medium text-petrol">{t("customer.readingFile")}</p>
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ) : inspected ? (
            <div className="flex items-center gap-3.5">
              <div className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-border-warm bg-ivory shadow-warm-sm">
                {inspected.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={inspected.thumbnailUrl}
                    alt={inspected.displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <FileText className="h-7 w-7 text-petrol" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-heading text-sm font-bold text-espresso">
                  {inspected.displayName}
                </p>
                <p className="mt-0.5 text-xs text-espresso-muted">
                  {formatFileSize(inspected.sizeBytes)}
                  {effectivePageCount > 0 && (
                    <>
                      {" · "}
                      <strong className="text-petrol">
                        {formatPagesLabel(effectivePageCount)}
                      </strong>
                    </>
                  )}
                </p>
                {inspected.pageCount > 0 ? (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-success-fg">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {inspected.pageCount === 1
                        ? t("customer.fileReadySingle")
                        : t("customer.fileReady", {
                          pages: formatPagesLabel(inspected.pageCount),
                        })}
                    </span>
                  </p>
                ) : (
                  <div className="mt-2">
                    <Input
                      label="Enter page count"
                      type="number"
                      min="1"
                      max="500"
                      placeholder="e.g. 5"
                      value={manualPageCount}
                      onChange={(e) => setManualPageCount(e.target.value)}
                      helperText="We couldn't auto-read the pages on this phone — type the count to continue."
                    />
                  </div>
                )}
              </div>
              <Button
                variant="outline"
                className="min-h-10 shrink-0 px-3 text-xs"
                onClick={() => fileInputRef.current?.click()}
              >
                {t("customer.changeFile")}
              </Button>
            </div>
          ) : (
            <label
              htmlFor="printdrop-file-input"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void handleFileSelect(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex min-h-[210px] cursor-pointer flex-col items-center justify-center gap-3 rounded-[14px] border-2 border-dashed px-6 py-8 text-center transition-colors duration-200",
                isDragging
                  ? "border-camel bg-camel-soft/50"
                  : "border-camel bg-ivory hover:bg-camel-soft/30"
              )}
            >
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-petrol text-ivory shadow-warm-sm">
                <UploadCloud className="h-7 w-7" aria-hidden="true" />
              </span>
              <div>
                <p className="font-heading text-lg font-bold text-espresso">
                  {t("customer.dropzoneTitle")}
                </p>
                <p className="mt-0.5 text-sm text-espresso-muted">
                  {t("customer.dropzoneHint")}
                </p>
              </div>
              <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-medium text-espresso-muted">
                {t("customer.dropzoneFormats", { maxMb: MAX_FILE_SIZE_MB })}
              </span>
            </label>
          )}

          <p className="flex items-center gap-1.5 text-xs text-espresso-muted">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-petrol" aria-hidden="true" />
            <span>{t("brand.privacyBadge")}</span>
          </p>

          {fileError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-danger-fg/20 bg-danger-bg px-3.5 py-2.5 text-sm text-danger-fg"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{fileError}</p>
            </div>
          )}
        </Card>

        {/* SETTINGS CARD */}
        {inspected && (
          <Card elevated className="animate-gentle-pop flex flex-col gap-5">
            <h2 className="font-heading text-base font-bold text-petrol">
              {t("customer.step2Title")}
            </h2>

            {/* Color segmented toggle */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-espresso-muted">
                {t("customer.colorModeLabel")}
              </span>
              <div className="grid grid-cols-2 rounded-[12px] bg-surface-muted p-1">
                {(["bw", "color"] as const).map((mode) => {
                  const active = colorMode === mode;
                  const rate = mode === "bw" ? shop.bwPricePaise : shop.colorPricePaise;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setColorMode(mode)}
                      className={cn(
                        "flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-[10px] px-2 py-1.5 text-center transition-colors duration-200",
                        active
                          ? "bg-camel text-espresso shadow-warm-sm"
                          : "text-espresso-muted hover:text-espresso"
                      )}
                    >
                      <span className="font-heading text-sm font-bold leading-tight">
                        {mode === "bw" ? t("common.bw") : t("common.color")}
                      </span>
                      <span className="text-[11px] font-medium opacity-90">
                        {t("customer.ratePerPage", { rate: formatINR(rate) })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sides segmented toggle */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-espresso-muted">
                {t("customer.sidesLabel")}
              </span>
              <div className="grid grid-cols-2 rounded-[12px] bg-surface-muted p-1">
                {[
                  { value: false, label: t("common.singleSided"), hint: null },
                  {
                    value: true,
                    label: t("common.doubleSided"),
                    hint:
                      shop.duplexDiscountPaisePerSheet > 0
                        ? t("customer.duplexHint", {
                          discount: formatINR(shop.duplexDiscountPaisePerSheet),
                        })
                        : null,
                  },
                ].map((opt) => {
                  const active = duplex === opt.value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDuplex(opt.value)}
                      className={cn(
                        "flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-[10px] px-2 py-1.5 text-center transition-colors duration-200",
                        active
                          ? "bg-camel text-espresso shadow-warm-sm"
                          : "text-espresso-muted hover:text-espresso"
                      )}
                    >
                      <span className="font-heading text-sm font-bold leading-tight">
                        {opt.label}
                      </span>
                      {opt.hint && (
                        <span className="text-[11px] font-medium opacity-90">{opt.hint}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Page range */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="printdrop-page-range"
                  className="text-xs font-semibold uppercase tracking-wide text-espresso-muted"
                >
                  {t("customer.pageRangeLabel")}
                </label>
                <button
                  type="button"
                  onClick={() => setPageRangeInput("all")}
                  className="cursor-pointer rounded-full bg-surface-muted px-2.5 py-1 text-[11px] font-semibold text-petrol hover:bg-camel-soft"
                >
                  {t("customer.pageRangeAllChip", { total: effectivePageCount })}
                </button>
              </div>
              <Input
                id="printdrop-page-range"
                value={pageRangeInput}
                onChange={(e) => setPageRangeInput(e.target.value)}
                placeholder={t("customer.pageRangePlaceholder")}
                errorText={pageRangeError ?? undefined}
                helperText={
                  !pageRangeError
                    ? t("customer.pageRangeHelp", { total: effectivePageCount })
                    : undefined
                }
              />
            </div>

            {/* Copies stepper */}
            <div className="flex items-center justify-between rounded-[12px] border border-border-warm bg-ivory px-4 py-2.5">
              <div>
                <p className="text-sm font-semibold text-espresso">
                  {t("customer.copiesLabel")}
                </p>
                <p className="text-xs text-espresso-muted">{formatCopiesLabel(copies)}</p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label={t("customer.decreaseCopies")}
                  disabled={copies <= 1}
                  onClick={() => setCopies((c) => Math.max(1, c - 1))}
                  className="inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-[12px] border border-border-warm bg-surface text-espresso hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Minus className="h-5 w-5" aria-hidden="true" />
                </button>
                <span
                  aria-live="polite"
                  className="w-8 text-center font-heading text-lg font-bold text-petrol"
                >
                  {copies}
                </span>
                <button
                  type="button"
                  aria-label={t("customer.increaseCopies")}
                  disabled={copies >= MAX_COPIES}
                  onClick={() => setCopies((c) => Math.min(MAX_COPIES, c + 1))}
                  className="inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-[12px] border border-border-warm bg-surface text-espresso hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Payment choice (shown when shop enables both online and counter) */}
            {shop.acceptOnlinePayment && shop.acceptPayAtCounter && (
              <div className="flex flex-col gap-2 border-t border-border-warm pt-4">
                <span className="text-xs font-semibold uppercase tracking-wide text-espresso-muted">
                  {t("customer.paymentMethodLabel")}
                </span>
                <div className="grid grid-cols-2 rounded-[12px] bg-surface-muted p-1">
                  <button
                    type="button"
                    aria-pressed={paymentMethod === "online"}
                    onClick={() => setPaymentMethod("online")}
                    className={cn(
                      "min-h-12 cursor-pointer rounded-[10px] px-2 py-2 text-center font-heading text-xs font-bold transition-colors duration-200",
                      paymentMethod === "online"
                        ? "bg-camel text-espresso shadow-warm-sm"
                        : "text-espresso-muted hover:text-espresso"
                    )}
                  >
                    {t("customer.payOnlineOption")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={paymentMethod === "counter"}
                    onClick={() => setPaymentMethod("counter")}
                    className={cn(
                      "min-h-12 cursor-pointer rounded-[10px] px-2 py-2 text-center font-heading text-xs font-bold transition-colors duration-200",
                      paymentMethod === "counter"
                        ? "bg-camel text-espresso shadow-warm-sm"
                        : "text-espresso-muted hover:text-espresso"
                    )}
                  >
                    {t("customer.payCounterOption")}
                  </button>
                </div>
              </div>
            )}

            {slowNotice && (
              <p
                role="status"
                className="rounded-[12px] bg-warning-bg px-3.5 py-2 text-xs font-semibold text-warning-fg"
              >
                Slow connection, still trying...
              </p>
            )}

            {isSubmitting && uploadProgress !== null && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs font-medium text-petrol">
                  <span>{submitLabel || t("customer.uploadProgress")}</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full rounded-full bg-terracotta transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-[12px] border border-danger-fg/20 bg-danger-bg px-3.5 py-3 text-sm text-danger-fg"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{submitError}</p>
                </div>
                <Button
                  variant="outline"
                  className="min-h-10 self-start border-danger-fg/30 bg-surface text-xs text-danger-fg"
                  onClick={() => void handleSend()}
                >
                  {t("common.retry")}
                </Button>
              </div>
            )}
          </Card>
        )}
      </main>

      {/* Sticky bottom bar with total + breakdown + terracotta Send to print */}
      {inspected && priceBreakdown && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border-warm bg-surface/95 shadow-warm-lg backdrop-blur-sm">
          <div className="mx-auto flex w-full max-w-lg flex-col px-4 py-3">
            {showBreakdown && (
              <div className="mb-3 flex flex-col gap-1.5 rounded-[12px] border border-border-warm bg-ivory px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between text-espresso">
                  <span>
                    {t("customer.priceBreakdownBase", {
                      pages: formatPagesLabel(priceBreakdown.selectedPageCount),
                      rate: formatINR(priceBreakdown.ratePerPagePaise),
                      copies: formatCopiesLabel(priceBreakdown.copies),
                    })}
                  </span>
                  <span className="font-semibold">
                    {formatINR(priceBreakdown.subtotalPaise)}
                  </span>
                </div>
                {priceBreakdown.duplexDiscountPaise > 0 && (
                  <div className="flex items-center justify-between text-success-fg">
                    <span className="flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {t("customer.priceBreakdownDiscount", {
                        sheets: priceBreakdown.doubleSidedSheetsTotal,
                      })}
                    </span>
                    <span className="font-semibold">
                      -{formatINR(priceBreakdown.duplexDiscountPaise)}
                    </span>
                  </div>
                )}
                <p className="text-[11px] text-espresso-muted">
                  {duplex ? t("common.doubleSided") : t("common.singleSided")} ·{" "}
                  {formatSheetsLabel(priceBreakdown.totalSheets)}
                </p>
              </div>
            )}

            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col">
                <span className="font-heading text-2xl font-bold leading-none text-petrol">
                  {formatINR(priceBreakdown.totalPaise)}
                </span>
                <button
                  type="button"
                  onClick={() => setShowBreakdown((b) => !b)}
                  className="mt-1 inline-flex cursor-pointer items-center gap-0.5 text-xs font-medium text-espresso-muted hover:text-petrol"
                >
                  <span>
                    {showBreakdown
                      ? t("customer.hideBreakdown")
                      : t("customer.viewBreakdown")}
                  </span>
                  {showBreakdown ? (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <Button
                size="lg"
                disabled={!parsedRange?.ok}
                isLoading={isSubmitting}
                onClick={() => void handleSend()}
                className="min-w-[186px]"
              >
                {isSubmitting
                  ? submitLabel || t("customer.sendingButton")
                  : shop.acceptOnlinePayment &&
                    paymentMethod === "online" &&
                    priceBreakdown.totalPaise > 0
                    ? t("customer.payAndSendButton", {
                      amount: formatINR(priceBreakdown.totalPaise),
                    })
                    : t("customer.sendButton")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
