import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { t } from "@printdrop/shared";
import { Button, Card } from "@/components/ui";
import { PrintSignButton } from "@/components/owner/print-sign-button";
import { buildCustomerShopUrlInfo } from "@/lib/app-url";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { getOwnerShopById } from "@/lib/store";

export default async function PrintableSignPage() {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    redirect("/login");
  }

  const shop = await getOwnerShopById(owner.shopId);
  if (!shop) {
    redirect("/dashboard");
  }

  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") || "http";
  const reqOrigin = host ? `${proto}://${host}` : null;

  const urlInfo = buildCustomerShopUrlInfo(shop.slug, shop.publicBaseUrl, reqOrigin);
  const qrDataUrl = await QRCode.toDataURL(urlInfo.shopUrl, {
    width: 560,
    margin: 2,
    color: { dark: "#1B3848", light: "#FAF6F2" },
  });

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-ivory p-6">
      {urlInfo.isLocalhost ? (
        <div
          role="status"
          className="flex max-w-[420px] items-start gap-2 rounded-[14px] border border-warning-fg/25 bg-warning-bg p-4 text-sm text-warning-fg print:hidden"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("owner.settings.qrLocalhostWarning")}</span>
        </div>
      ) : (
        <div
          role="status"
          className="flex max-w-[420px] items-center gap-2 rounded-[14px] border border-success-fg/20 bg-success-bg px-4 py-2.5 text-sm font-semibold text-success-fg print:hidden"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("owner.settings.qrPhonesOk")}</span>
        </div>
      )}

      <div className="flex flex-wrap justify-center gap-3 print:hidden">
        <Link href="/dashboard/settings">
          <Button variant="outline">{t("common.back")}</Button>
        </Link>
        <a href="/api/owner/sign">
          <Button variant="secondary">{t("owner.settings.qrDownloadBtn")}</Button>
        </a>
        <PrintSignButton />
      </div>

      <Card elevated className="flex w-full max-w-[420px] flex-col items-center gap-5 overflow-hidden p-0 text-center">
        <div className="w-full border-b-4 border-terracotta bg-petrol px-6 py-7 text-ivory">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-camel">
            {t("brand.name")}
          </p>
          <h1 className="mt-1 font-heading text-2xl font-bold">{shop.name}</h1>
        </div>
        <div className="flex flex-col items-center gap-4 px-6 pb-8 pt-2">
          <p className="font-heading text-xl font-bold text-petrol">
            {t("owner.settings.qrSubtitle")}
          </p>
          <div className="rounded-[16px] border-2 border-camel bg-surface p-3 shadow-warm-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrDataUrl} alt={urlInfo.shopUrl} className="h-60 w-60" />
          </div>
          <p className="text-sm font-semibold text-petrol">
            {t("brand.privacyBadge")}
          </p>
          <code className="break-all text-xs text-espresso-muted">{urlInfo.shopUrl}</code>
        </div>
      </Card>
    </main>
  );
}
