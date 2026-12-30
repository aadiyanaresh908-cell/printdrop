import * as React from "react";
import { t, type JobStatus } from "@printdrop/shared";
import { cn } from "@/lib/cn";

export type BadgeTone = "neutral" | "camel" | "petrol" | "success" | "warning" | "danger";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const toneClasses: Record<BadgeTone, string> = {
  neutral: "bg-surface-muted text-espresso border-border-warm",
  camel: "bg-camel text-espresso border-camel/80",
  petrol: "bg-petrol text-ivory border-petrol",
  success: "bg-success-bg text-success-fg border-success-fg/20",
  warning: "bg-warning-bg text-warning-fg border-warning-fg/20",
  danger: "bg-danger-bg text-danger-fg border-danger-fg/20",
};

export function Badge({ className, tone = "neutral", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-wide",
        toneClasses[tone],
        className
      )}
      {...props}
    />
  );
}

const statusToneMap: Record<JobStatus, BadgeTone> = {
  new: "camel",
  approved: "petrol",
  printing: "warning",
  done: "success",
  rejected: "danger",
  failed: "danger",
};

export function StatusChip({ status, className }: { status: JobStatus; className?: string }) {
  return (
    <Badge tone={statusToneMap[status]} className={className}>
      {t(`status.${status}`)}
    </Badge>
  );
}
