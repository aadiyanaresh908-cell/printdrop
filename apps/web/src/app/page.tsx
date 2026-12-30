import { Printer, ShieldCheck } from "lucide-react";
import { t } from "@printdrop/shared";
import { Card } from "@/components/ui";
import { LandingActions } from "@/components/landing/landing-actions";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-5 py-12">
      <Card elevated className="flex w-full max-w-md flex-col items-center gap-6 px-6 py-9 text-center sm:px-8">
        <div className="flex flex-col items-center gap-3">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-[16px] bg-petrol text-ivory shadow-warm-sm">
            <Printer className="h-7 w-7" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-petrol">
              {t("brand.name")}
            </h1>
            <p className="mt-1 text-base font-medium text-espresso-muted">
              {t("brand.tagline")}
            </p>
          </div>
        </div>

        <LandingActions />

        <p className="flex items-center gap-1.5 text-xs font-medium text-espresso-muted">
          <ShieldCheck className="h-4 w-4 shrink-0 text-petrol" aria-hidden="true" />
          <span>{t("brand.privacyBadge")}</span>
        </p>
      </Card>
    </main>
  );
}
