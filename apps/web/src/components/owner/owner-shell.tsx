"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  History,
  Inbox,
  LogOut,
  Printer,
  Settings,
  Wifi,
  WifiOff,
} from "lucide-react";
import { t } from "@printdrop/shared";
import { cn } from "@/lib/cn";

export type OwnerNavSection = "queue" | "history" | "settings";

interface OwnerShellProps {
  shopName: string;
  agentOnline: boolean;
  activeNav: OwnerNavSection;
  onSelectSection?: (section: "queue" | "history") => void;
  children: React.ReactNode;
}

export function OwnerShell({
  shopName,
  agentOnline,
  activeNav,
  onSelectSection,
  children,
}: OwnerShellProps) {
  const router = useRouter();

  async function handleSignOut() {
    await fetch("/api/owner/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen flex-col bg-ivory lg:flex-row">
      {/* Left Sidebar in Deep Petrol Blue */}
      <aside className="flex w-full shrink-0 flex-col bg-petrol text-ivory shadow-warm-md lg:sticky lg:top-0 lg:h-screen lg:w-64">
        <div className="flex items-center gap-3 border-b border-ivory/10 px-5 py-5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-camel text-espresso shadow-warm-sm">
            <Printer className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-heading text-base font-bold leading-tight">
              {t("brand.name")}
            </p>
            <p className="truncate text-xs text-ivory/75">{shopName}</p>
          </div>
        </div>

        <nav className="flex flex-row gap-1.5 overflow-x-auto px-3 py-3 lg:flex-1 lg:flex-col lg:py-4">
          {onSelectSection ? (
            <>
              <button
                type="button"
                onClick={() => onSelectSection("queue")}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center gap-3 rounded-[12px] px-4 text-sm font-semibold transition-colors duration-200 whitespace-nowrap",
                  activeNav === "queue"
                    ? "bg-camel text-espresso shadow-warm-sm"
                    : "text-ivory/85 hover:bg-petrol-soft hover:text-ivory"
                )}
              >
                <Inbox className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t("owner.nav.queue")}</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectSection("history")}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center gap-3 rounded-[12px] px-4 text-sm font-semibold transition-colors duration-200 whitespace-nowrap",
                  activeNav === "history"
                    ? "bg-camel text-espresso shadow-warm-sm"
                    : "text-ivory/85 hover:bg-petrol-soft hover:text-ivory"
                )}
              >
                <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t("owner.nav.history")}</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href="/dashboard"
                className="flex min-h-12 items-center gap-3 rounded-[12px] px-4 text-sm font-semibold text-ivory/85 transition-colors duration-200 hover:bg-petrol-soft hover:text-ivory whitespace-nowrap"
              >
                <Inbox className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t("owner.nav.queue")}</span>
              </Link>
              <Link
                href="/dashboard?tab=history"
                className="flex min-h-12 items-center gap-3 rounded-[12px] px-4 text-sm font-semibold text-ivory/85 transition-colors duration-200 hover:bg-petrol-soft hover:text-ivory whitespace-nowrap"
              >
                <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t("owner.nav.history")}</span>
              </Link>
            </>
          )}

          <Link
            href="/dashboard/settings"
            className={cn(
              "flex min-h-12 items-center gap-3 rounded-[12px] px-4 text-sm font-semibold transition-colors duration-200 whitespace-nowrap",
              activeNav === "settings"
                ? "bg-camel text-espresso shadow-warm-sm"
                : "text-ivory/85 hover:bg-petrol-soft hover:text-ivory"
            )}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t("owner.nav.settings")}</span>
          </Link>
        </nav>

        <div className="flex items-center justify-between gap-2 border-t border-ivory/10 px-4 py-4 lg:flex-col lg:items-stretch lg:gap-3">
          <div
            className={cn(
              "flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-xs font-semibold",
              agentOnline
                ? "bg-success-bg text-success-fg"
                : "bg-warning-bg text-warning-fg"
            )}
          >
            {agentOnline ? (
              <Wifi className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {agentOnline ? t("owner.agent.connected") : t("owner.agent.offline")}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-3 text-xs font-semibold text-ivory/80 transition-colors duration-200 hover:bg-petrol-soft hover:text-ivory"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t("owner.nav.signOut")}</span>
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:py-8">{children}</main>
    </div>
  );
}
