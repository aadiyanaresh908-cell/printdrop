import Link from "next/link";
import { Printer, SearchX } from "lucide-react";
import { t } from "@printdrop/shared";
import { Button, Card } from "@/components/ui";
import { CustomerFlow } from "@/components/customer/customer-flow";
import { getPublicShopConfig } from "@/lib/shop-config";

export default async function CustomerShopPage({
  params,
}: {
  params: Promise<{ shopSlug: string }>;
}) {
  const { shopSlug } = await params;
  const shop = await getPublicShopConfig(shopSlug);

  if (!shop) {
    return (
      <main className="min-h-screen overflow-x-hidden bg-ivory">
        <header className="bg-petrol text-ivory shadow-warm-sm">
          <div className="mx-auto flex w-full max-w-lg items-center gap-3 px-4 py-3.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-camel text-espresso">
              <Printer className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="font-heading text-lg font-bold">{t("brand.name")}</p>
          </div>
        </header>
        <div className="mx-auto flex w-full max-w-lg px-4 py-12">
          <Card elevated className="flex w-full flex-col items-center gap-4 py-8 text-center">
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-surface-muted text-petrol">
              <SearchX className="h-7 w-7" aria-hidden="true" />
            </span>
            <h1 className="font-heading text-xl font-bold text-espresso">
              {t("customer.shopNotFoundTitle")}
            </h1>
            <p className="max-w-xs text-sm leading-relaxed text-espresso-muted">
              {t("customer.shopNotFoundBody")}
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

  return (
    <div className="overflow-x-hidden">
      <CustomerFlow shop={shop} />
    </div>
  );
}
