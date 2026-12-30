"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  Printer,
} from "lucide-react";
import { paiseToRupees, rupeesToPaise, t, type OwnerShopConfig } from "@printdrop/shared";
import { Button, Card, Input } from "@/components/ui";
import { cn } from "@/lib/cn";

interface UrlInfo {
  baseUrl: string;
  isLocalhost: boolean;
  shopUrl: string;
}

export function OnboardingWizard({
  initialShop,
  urlInfo,
}: {
  initialShop: OwnerShopConfig;
  urlInfo: UrlInfo;
}) {
  const router = useRouter();
  const [step, setStep] = React.useState<1 | 2 | 3>(1);

  const [shopName, setShopName] = React.useState(initialShop.name);
  const [ownerName, setOwnerName] = React.useState(initialShop.ownerName);
  const [phone, setPhone] = React.useState(initialShop.phone);
  const [address, setAddress] = React.useState(initialShop.address);

  // Prices start empty for new owners — NO pre-filled sample values!
  const [bwRupees, setBwRupees] = React.useState(
    initialShop.bwPricePaise > 0 ? String(paiseToRupees(initialShop.bwPricePaise)) : ""
  );
  const [colorRupees, setColorRupees] = React.useState(
    initialShop.colorPricePaise > 0 ? String(paiseToRupees(initialShop.colorPricePaise)) : ""
  );
  const [discountRupees, setDiscountRupees] = React.useState(
    initialShop.duplexDiscountPaisePerSheet > 0
      ? String(paiseToRupees(initialShop.duplexDiscountPaisePerSheet))
      : ""
  );
  const [printerName, setPrinterName] = React.useState(initialShop.printerName);

  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!urlInfo.shopUrl || urlInfo.isLocalhost) {
      setQrDataUrl(null);
      return;
    }
    void QRCode.toDataURL(urlInfo.shopUrl, {
      width: 420,
      margin: 2,
      color: { dark: "#1B3848", light: "#FAF6F2" },
    }).then(setQrDataUrl);
  }, [urlInfo]);

  async function finishOnboarding() {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/owner/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: shopName.trim(),
          ownerName: ownerName.trim(),
          phone: phone.trim(),
          address: address.trim(),
          bwPricePaise: rupeesToPaise(Number(bwRupees || 0)),
          colorPricePaise: rupeesToPaise(Number(colorRupees || 0)),
          duplexDiscountPaisePerSheet: rupeesToPaise(Number(discountRupees || 0)),
          printerName: printerName.trim(),
          onboardingCompleted: true,
        }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setError(data.message || t("errors.generic"));
        setSaving(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError(t("errors.network"));
      setSaving(false);
    }
  }

  const stepsMeta = [
    { id: 1 as const, label: t("owner.onboarding.step1") },
    { id: 2 as const, label: t("owner.onboarding.step2") },
    { id: 3 as const, label: t("owner.onboarding.step3") },
  ];

  const pricesValid = bwRupees.trim() !== "" && colorRupees.trim() !== "";

  return (
    <main className="min-h-screen bg-ivory px-4 py-10">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-petrol text-ivory shadow-warm-sm">
            <Printer className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="font-heading text-2xl font-bold text-petrol sm:text-3xl">
            {t("owner.onboarding.title")}
          </h1>
          <p className="text-sm text-espresso-muted">{t("owner.onboarding.subtitle")}</p>
        </div>

        {/* 3-step indicator */}
        <div className="flex items-center justify-between px-2">
          {stepsMeta.map((s, idx) => (
            <React.Fragment key={s.id}>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex h-7 w-7 items-center justify-center rounded-full font-heading text-xs font-bold",
                    s.id <= step ? "bg-camel text-espresso" : "bg-surface-muted text-espresso-muted"
                  )}
                >
                  {s.id < step ? "✓" : s.id}
                </span>
                <span className="text-xs font-semibold text-petrol">{s.label}</span>
              </div>
              {idx < stepsMeta.length - 1 && (
                <div
                  className={cn(
                    "mx-2 h-0.5 flex-1 rounded-full",
                    s.id < step ? "bg-camel" : "bg-border-warm"
                  )}
                />
              )}
            </React.Fragment>
          ))}
        </div>

        <Card elevated className="flex flex-col gap-5 p-6 sm:p-7">
          {step === 1 && (
            <>
              <h2 className="font-heading text-lg font-bold text-petrol">
                {t("owner.onboarding.step1Title")}
              </h2>
              <Input
                label={t("owner.register.shopNameLabel")}
                placeholder={t("owner.register.shopNamePlaceholder")}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                required
              />
              <Input
                label={t("owner.register.ownerNameLabel")}
                placeholder={t("owner.register.ownerNamePlaceholder")}
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                required
              />
              <Input
                label={t("owner.register.phoneLabel")}
                placeholder={t("owner.register.phonePlaceholder")}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
              <Input
                label={t("owner.register.addressLabel")}
                placeholder={t("owner.register.addressPlaceholder")}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
              />
              <Button
                size="lg"
                className="w-full"
                disabled={!shopName.trim() || !ownerName.trim()}
                onClick={() => setStep(2)}
              >
                <span>{t("common.continue")}</span>
                <ArrowRight className="ml-1 inline h-4 w-4" aria-hidden="true" />
              </Button>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <h2 className="font-heading text-lg font-bold text-petrol">
                  {t("owner.onboarding.step2Title")}
                </h2>
                <p className="mt-1 text-sm text-espresso-muted">
                  {t("owner.onboarding.step2Body")}
                </p>
              </div>
              <Input
                label={t("owner.settings.bwPriceLabel")}
                type="number"
                step="0.5"
                min="0"
                placeholder={t("owner.onboarding.bwPlaceholder")}
                value={bwRupees}
                onChange={(e) => setBwRupees(e.target.value)}
                required
              />
              <Input
                label={t("owner.settings.colorPriceLabel")}
                type="number"
                step="0.5"
                min="0"
                placeholder={t("owner.onboarding.colorPlaceholder")}
                value={colorRupees}
                onChange={(e) => setColorRupees(e.target.value)}
                required
              />
              <Input
                label={t("owner.settings.duplexDiscountLabel")}
                type="number"
                step="0.25"
                min="0"
                placeholder={t("owner.onboarding.discountPlaceholder")}
                value={discountRupees}
                onChange={(e) => setDiscountRupees(e.target.value)}
                helperText={t("owner.settings.duplexDiscountHelp")}
              />
              <div className="flex gap-3">
                <Button variant="outline" size="lg" onClick={() => setStep(1)} leftIcon={<ArrowLeft className="h-4 w-4" />}>
                  {t("common.back")}
                </Button>
                <Button size="lg" className="flex-1" disabled={!pricesValid} onClick={() => setStep(3)}>
                  <span>{t("common.continue")}</span>
                  <ArrowRight className="ml-1 inline h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div>
                <h2 className="font-heading text-lg font-bold text-petrol">
                  {t("owner.onboarding.step3Title")}
                </h2>
                <p className="mt-1 text-sm text-espresso-muted">
                  {t("owner.onboarding.step3Body")}
                </p>
              </div>

              <Input
                label={t("owner.settings.printerNameLabel")}
                placeholder={t("owner.onboarding.printerPlaceholder")}
                value={printerName}
                onChange={(e) => setPrinterName(e.target.value)}
                helperText={t("owner.settings.printerNameHelp")}
              />

              {urlInfo.isLocalhost ? (
                <div
                  role="alert"
                  className="flex flex-col gap-2 rounded-[14px] border border-warning-fg/25 bg-warning-bg p-4 text-sm text-warning-fg"
                >
                  <p className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t("owner.settings.qrLocalhostWarning")}</span>
                  </p>
                  <p className="text-xs leading-relaxed">{t("owner.settings.qrFixLan")}</p>
                  <p className="text-xs leading-relaxed">{t("owner.settings.qrFixVercel")}</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 rounded-[14px] border-2 border-camel bg-ivory p-4 text-center">
                  {qrDataUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrDataUrl}
                      alt={urlInfo.shopUrl}
                      className="h-44 w-44 rounded-[10px] border border-border-warm bg-surface p-1.5"
                    />
                  )}
                  <p className="text-xs font-medium text-espresso-muted">
                    {t("owner.settings.qrOpenOnPhoneHint")}
                  </p>
                  <div className="flex w-full items-center gap-2 rounded-[10px] bg-surface px-3 py-2 text-xs">
                    <code className="flex-1 truncate text-left text-petrol">{urlInfo.shopUrl}</code>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(urlInfo.shopUrl);
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1800);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 font-semibold text-petrol"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copied ? t("owner.settings.copied") : t("owner.settings.qrCopyLink")}</span>
                    </button>
                  </div>
                  <a href="/api/owner/sign" className="w-full">
                    <Button variant="secondary" className="w-full">
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>{t("owner.settings.qrDownloadBtn")}</span>
                    </Button>
                  </a>
                </div>
              )}

              {error && <p className="text-sm text-danger-fg">{error}</p>}

              <div className="flex gap-3">
                <Button variant="outline" size="lg" onClick={() => setStep(2)} leftIcon={<ArrowLeft className="h-4 w-4" />}>
                  {t("common.back")}
                </Button>
                <Button
                  size="lg"
                  className="flex-1"
                  isLoading={saving}
                  onClick={() => void finishOnboarding()}
                >
                  {saving ? t("owner.onboarding.finishing") : t("owner.onboarding.finishBtn")}
                </Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </main>
  );
}
