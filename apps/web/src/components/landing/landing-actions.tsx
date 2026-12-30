"use client";

import * as React from "react";
import Link from "next/link";
import { QrCode, Store } from "lucide-react";
import { t } from "@printdrop/shared";
import { Button } from "@/components/ui";

export function LandingActions() {
  const [showCustomerInfo, setShowCustomerInfo] = React.useState(false);

  return (
    <div className="flex w-full flex-col gap-3">
      <Button
        size="lg"
        className="w-full"
        onClick={() => setShowCustomerInfo((prev) => !prev)}
        leftIcon={<QrCode className="h-5 w-5" />}
      >
        {t("landing.customerCta")}
      </Button>

      {showCustomerInfo && (
        <div
          role="status"
          className="animate-gentle-pop flex flex-col gap-1.5 rounded-[14px] border border-camel/50 bg-ivory p-4 text-left"
        >
          <p className="font-heading text-sm font-bold text-petrol">
            {t("landing.customerHelpTitle")}
          </p>
          <p className="text-sm leading-relaxed text-espresso-muted">
            {t("landing.customerHelpBody")}
          </p>
        </div>
      )}

      <Link href="/login" className="w-full">
        <Button
          size="lg"
          variant="secondary"
          className="w-full"
          leftIcon={<Store className="h-5 w-5" />}
        >
          {t("landing.ownerCta")}
        </Button>
      </Link>
    </div>
  );
}
