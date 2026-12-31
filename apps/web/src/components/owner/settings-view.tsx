"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  QrCode,
} from "lucide-react";
import {
  isPublicUrl,
  paiseToRupees,
  QR_RENDER_OPTIONS,
  rupeesToPaise,
  t,
  type OwnerShopConfig,
} from "@printdrop/shared";
import { Button, Card, Input, Skeleton } from "@/components/ui";
import { OwnerShell } from "@/components/owner/owner-shell";

interface SettingsPayload extends OwnerShopConfig {
  publicUrlInfo?: {
    baseUrl: string;
    isPublic: boolean;
    isLocalhost: boolean;
    shopUrl: string;
    source: "shop" | "env" | "browser" | "non_public";
  };
}

function cleanBase(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function resolveClientBaseUrl(
  savedPublicBaseUrl: string,
  envUrl: string | undefined,
  browserOrigin: string
): string {
  const saved = cleanBase(savedPublicBaseUrl);
  const env = cleanBase(envUrl ?? "");
  const origin = cleanBase(browserOrigin);

  if (saved) return saved;
  if (env && isPublicUrl(env)) return env;
  if (origin && isPublicUrl(origin)) return origin;
  return origin || env || "http://localhost:3000";
}

export function SettingsView() {
  const router = useRouter();
  const [shop, setShop] = React.useState<SettingsPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [savedNotice, setSavedNotice] = React.useState(false);
  const [savingUrl, setSavingUrl] = React.useState(false);
  const [urlSavedNotice, setUrlSavedNotice] = React.useState(false);
  const [urlError, setUrlError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [name, setName] = React.useState("");
  const [ownerName, setOwnerName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [publicBaseUrl, setPublicBaseUrl] = React.useState("");
  const [bwRupees, setBwRupees] = React.useState("");
  const [colorRupees, setColorRupees] = React.useState("");
  const [discountRupees, setDiscountRupees] = React.useState("");
  const [printerName, setPrinterName] = React.useState("");
  const [acceptOnlinePayment, setAcceptOnlinePayment] = React.useState(false);
  const [acceptPayAtCounter, setAcceptPayAtCounter] = React.useState(true);

  const [browserOrigin, setBrowserOrigin] = React.useState("");
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const [newAgentKey, setNewAgentKey] = React.useState<string | null>(null);
  const [rotating, setRotating] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState(false);

  React.useEffect(() => {
    setBrowserOrigin(window.location.origin);
    async function load() {
      const res = await fetch("/api/owner/settings", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) {
        setError(t("errors.generic"));
        setLoading(false);
        return;
      }
      const data = (await res.json()) as SettingsPayload;
      setShop(data);
      setName(data.name);
      setOwnerName(data.ownerName ?? "");
      setPhone(data.phone ?? "");
      setAddress(data.address ?? "");
      setPublicBaseUrl(data.publicBaseUrl ?? "");
      setBwRupees(String(paiseToRupees(data.bwPricePaise)));
      setColorRupees(String(paiseToRupees(data.colorPricePaise)));
      setDiscountRupees(String(paiseToRupees(data.duplexDiscountPaisePerSheet)));
      setPrinterName(data.printerName);
      setAcceptOnlinePayment(Boolean(data.acceptOnlinePayment));
      setAcceptPayAtCounter(Boolean(data.acceptPayAtCounter ?? true));
      setLoading(false);
    }
    void load();
  }, [router]);

  const effectiveBaseUrl = React.useMemo(() => {
    return resolveClientBaseUrl(
      shop?.publicBaseUrl ?? "",
      process.env.NEXT_PUBLIC_APP_URL,
      browserOrigin
    );
  }, [shop?.publicBaseUrl, browserOrigin]);

  const isPublic = isPublicUrl(effectiveBaseUrl);
  const customerUrl = shop ? `${effectiveBaseUrl}/s/${shop.slug}` : "";

  React.useEffect(() => {
    if (!customerUrl) return;
    let active = true;
    void QRCode.toDataURL(customerUrl, {
      ...QR_RENDER_OPTIONS,
      width: 560,
    }).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [customerUrl]);

  async function saveShopFields(nextPublicBaseUrl?: string) {
    const res = await fetch("/api/owner/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        publicBaseUrl: cleanBase(
          nextPublicBaseUrl !== undefined ? nextPublicBaseUrl : publicBaseUrl
        ),
        bwPricePaise: rupeesToPaise(Number(bwRupees) || 0),
        colorPricePaise: rupeesToPaise(Number(colorRupees) || 0),
        duplexDiscountPaisePerSheet: rupeesToPaise(Number(discountRupees) || 0),
        printerName: printerName.trim(),
        acceptOnlinePayment,
        acceptPayAtCounter: acceptOnlinePayment ? acceptPayAtCounter : true,
      }),
    });
    const data = (await res.json()) as SettingsPayload & { message?: string };
    return { ok: res.ok, data };
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      const { ok, data } = await saveShopFields();
      if (!ok) {
        setError(data.message || t("errors.generic"));
      } else {
        setShop(data);
        setSavedNotice(true);
      }
    } catch {
      setError(t("errors.network"));
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePublicUrl() {
    const candidate = cleanBase(publicBaseUrl);
    if (candidate && !/^https?:\/\/[^/\s]+/i.test(candidate)) {
      setUrlError("Please enter a full address starting with https:// or http://");
      return;
    }
    setUrlError(null);
    setUrlSavedNotice(false);
    setSavingUrl(true);
    try {
      const { ok, data } = await saveShopFields(candidate);
      if (!ok) {
        setUrlError(data.message || t("errors.generic"));
      } else {
        setShop(data);
        setPublicBaseUrl(data.publicBaseUrl ?? candidate);
        setUrlSavedNotice(true);
      }
    } catch {
      setUrlError(t("errors.network"));
    } finally {
      setSavingUrl(false);
    }
  }

  async function handleRotateKey() {
    setRotating(true);
    try {
      const res = await fetch("/api/owner/settings", { method: "POST" });
      const data = (await res.json()) as { plainKey?: string; prefix?: string };
      if (res.ok && data.plainKey) {
        setNewAgentKey(data.plainKey);
        setShop((prev) =>
          prev ? { ...prev, agentKeyPrefix: data.prefix ?? prev.agentKeyPrefix } : prev
        );
      }
    } finally {
      setRotating(false);
    }
  }

  return (
    <OwnerShell
      shopName={shop?.name ?? t("brand.name")}
      agentOnline={shop?.agentOnline ?? false}
      activeNav="settings"
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <div>
          <h1 className="font-heading text-2xl font-bold text-petrol sm:text-3xl">
            {t("owner.settings.title")}
          </h1>
          <p className="mt-1 text-sm text-espresso-muted">
            {t("owner.settings.subtitle")}
          </p>
        </div>

        {loading ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
            <div className="flex flex-col gap-6">
              <Card elevated>
                <h2 className="mb-4 font-heading text-lg font-bold text-petrol">
                  {t("owner.settings.shopDetailsTitle")}
                </h2>
                <form onSubmit={handleSave} className="flex flex-col gap-4">
                  <Input
                    label={t("owner.settings.shopNameLabel")}
                    placeholder={t("owner.register.shopNamePlaceholder")}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label={t("owner.register.ownerNameLabel")}
                      placeholder={t("owner.register.ownerNamePlaceholder")}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                    />
                    <Input
                      label={t("owner.register.phoneLabel")}
                      placeholder={t("owner.register.phonePlaceholder")}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                  <Input
                    label={t("owner.register.addressLabel")}
                    placeholder={t("owner.register.addressPlaceholder")}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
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
                  </div>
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
                  <Input
                    label={t("owner.settings.printerNameLabel")}
                    placeholder={t("owner.onboarding.printerPlaceholder")}
                    value={printerName}
                    onChange={(e) => setPrinterName(e.target.value)}
                    helperText={t("owner.settings.printerNameHelp")}
                  />

                  <div className="flex flex-col gap-3 rounded-[14px] border border-border-warm bg-ivory p-4">
                    <h3 className="font-heading text-sm font-bold text-petrol">
                      {t("owner.settings.paymentsTitle")}
                    </h3>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={acceptOnlinePayment}
                        onChange={(e) => setAcceptOnlinePayment(e.target.checked)}
                        className="mt-1 h-5 w-5 accent-petrol"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-espresso">
                          {t("owner.settings.acceptOnlineLabel")}
                        </span>
                        <span className="block text-xs text-espresso-muted">
                          {t("owner.settings.acceptOnlineHelp")}
                        </span>
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={acceptOnlinePayment ? acceptPayAtCounter : true}
                        disabled={!acceptOnlinePayment}
                        onChange={(e) => setAcceptPayAtCounter(e.target.checked)}
                        className="mt-1 h-5 w-5 accent-petrol disabled:opacity-50"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-espresso">
                          {t("owner.settings.acceptCounterLabel")}
                        </span>
                        <span className="block text-xs text-espresso-muted">
                          {t("owner.settings.acceptCounterHelp")}
                        </span>
                      </span>
                    </label>
                    <p className="text-[11px] text-espresso-muted">
                      {t("owner.settings.razorpayKeysNote")}
                    </p>
                  </div>

                  {error && <p className="text-sm text-danger-fg">{error}</p>}
                  {savedNotice && (
                    <p className="flex items-center gap-1.5 text-sm font-medium text-success-fg">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {t("common.saved")}
                    </p>
                  )}

                  <Button type="submit" size="lg" isLoading={saving} className="self-start">
                    {saving ? t("common.saving") : t("common.save")}
                  </Button>
                </form>
              </Card>

              <Card elevated className="flex flex-col gap-3.5">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-petrol" aria-hidden="true" />
                  <h2 className="font-heading text-lg font-bold text-petrol">
                    {t("owner.settings.agentKeyTitle")}
                  </h2>
                </div>
                <p className="text-sm text-espresso-muted">
                  {t("owner.settings.agentKeyBody")}
                </p>
                <p className="text-xs font-semibold text-petrol">
                  {shop?.agentKeyPrefix
                    ? t("owner.settings.agentKeyActive", { prefix: shop.agentKeyPrefix })
                    : t("owner.settings.agentKeyMissing")}
                </p>
                {newAgentKey && (
                  <div className="flex flex-col gap-2 rounded-[12px] border border-warning-fg/20 bg-warning-bg p-3.5">
                    <p className="text-xs font-semibold text-warning-fg">
                      {t("owner.settings.agentKeyOnceWarning")}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="flex-1 break-all text-xs font-bold text-espresso">
                        {newAgentKey}
                      </code>
                      <Button
                        variant="outline"
                        className="min-h-9 px-3 text-xs"
                        onClick={async () => {
                          await navigator.clipboard.writeText(newAgentKey);
                          setCopiedKey(true);
                          window.setTimeout(() => setCopiedKey(false), 1800);
                        }}
                      >
                        {copiedKey ? t("owner.settings.copied") : t("owner.settings.copyKeyBtn")}
                      </Button>
                    </div>
                  </div>
                )}
                <Button
                  variant="outline"
                  isLoading={rotating}
                  onClick={() => void handleRotateKey()}
                  className="self-start"
                >
                  {t("owner.settings.agentKeyRotateBtn")}
                </Button>
              </Card>
            </div>

            {/* Right column: PrintDrop public-address QR counter sign */}
            <Card elevated className="flex h-fit flex-col gap-4">
              <div className="flex items-center gap-2">
                <QrCode className="h-5 w-5 text-petrol" aria-hidden="true" />
                <h2 className="font-heading text-lg font-bold text-petrol">
                  {t("owner.settings.qrTitle")}
                </h2>
              </div>

              {/* Editable Public address input + Save */}
              <div className="flex flex-col gap-2">
                <Input
                  label={t("owner.settings.qrPublicUrlLabel")}
                  placeholder="https://xxxx.trycloudflare.com"
                  value={publicBaseUrl}
                  onChange={(e) => {
                    setPublicBaseUrl(e.target.value);
                    setUrlSavedNotice(false);
                  }}
                  errorText={urlError ?? undefined}
                />
                <div className="flex items-center gap-2">
                  <Button
                    isLoading={savingUrl}
                    onClick={() => void handleSavePublicUrl()}
                    className="min-h-10 px-4 text-xs"
                  >
                    {t("owner.settings.qrPublicUrlSave")}
                  </Button>
                  {urlSavedNotice && (
                    <p className="flex items-center gap-1 text-xs font-medium text-success-fg">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("common.saved")}
                    </p>
                  )}
                </div>
              </div>

              {/* Public vs localhost/private IP status */}
              {!isPublic ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[12px] border border-warning-fg/25 bg-warning-bg px-3.5 py-2.5 text-xs font-medium text-warning-fg"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Phones on other networks cannot open this. Run npm run share</span>
                </div>
              ) : (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-[12px] border border-success-fg/20 bg-success-bg px-3.5 py-2.5 text-xs font-semibold text-success-fg"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t("owner.settings.qrPhonesOk")}</span>
                </div>
              )}

              {/* High-contrast plain white QR (280x280, margin 4, level M, no rounded/tinted box touching code) */}
              <div className="flex flex-col items-center gap-3 text-center">
                <p className="font-heading text-base font-bold text-petrol">
                  {name || shop?.name}
                </p>
                <p className="text-xs text-espresso-muted">
                  {t("owner.settings.qrSubtitle")}
                </p>
                {qrDataUrl && (
                  <div className="bg-white p-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={customerUrl}
                      width={280}
                      height={280}
                      className="block h-[280px] w-[280px]"
                    />
                  </div>
                )}
                <p className="text-[11px] font-medium text-petrol">
                  {t("brand.privacyBadge")}
                </p>
              </div>

              {/* Full link + Copy link + Open link */}
              {customerUrl && (
                <div className="flex w-full flex-col gap-2">
                  <div className="rounded-[12px] bg-ivory px-3 py-2 text-xs">
                    <code className="break-all text-petrol">{customerUrl}</code>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      className="min-h-10 flex-1 text-xs"
                      onClick={async () => {
                        await navigator.clipboard.writeText(customerUrl);
                        setCopiedLink(true);
                        window.setTimeout(() => setCopiedLink(false), 1800);
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {copiedLink ? t("owner.settings.copied") : t("owner.settings.qrCopyLink")}
                      </span>
                    </Button>
                    <a
                      href={customerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1"
                    >
                      <Button variant="outline" className="min-h-10 w-full text-xs">
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Open link</span>
                      </Button>
                    </a>
                  </div>
                </div>
              )}

              {/* Download counter sign — never blocked */}
              <a href="/api/owner/sign" className="w-full">
                <Button size="lg" variant="secondary" className="w-full">
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{t("owner.settings.qrDownloadBtn")}</span>
                </Button>
              </a>
              <Link
                href="/dashboard/sign"
                className="text-center text-xs font-semibold text-petrol underline-offset-4 hover:underline"
              >
                {t("owner.settings.qrOpenPrintView")}
              </Link>
            </Card>
          </div>
        )}
      </div>
    </OwnerShell>
  );
}
