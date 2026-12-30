import * as React from "react";
import { cn } from "@/lib/cn";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
}

export function Card({ className, elevated = false, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[16px] border border-border-warm bg-surface p-5 sm:p-6",
        elevated ? "shadow-warm-md" : "shadow-warm-sm",
        className
      )}
      {...props}
    />
  );
}
