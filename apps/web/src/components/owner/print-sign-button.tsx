"use client";

import { Printer } from "lucide-react";
import { t } from "@printdrop/shared";
import { Button } from "@/components/ui";

export function PrintSignButton() {
  return (
    <Button onClick={() => window.print()}>
      <Printer className="h-4 w-4" aria-hidden="true" />
      <span>{t("owner.settings.qrDownloadBtn")}</span>
    </Button>
  );
}
