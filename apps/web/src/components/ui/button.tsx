import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "md" | "lg";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-terracotta text-ivory hover:bg-terracotta-hover active:bg-terracotta-hover shadow-warm-sm",
  secondary:
    "bg-petrol text-ivory hover:bg-petrol-soft active:bg-petrol-soft shadow-warm-sm",
  outline:
    "border border-border-warm bg-surface text-espresso hover:bg-surface-muted",
  ghost:
    "bg-transparent text-espresso hover:bg-surface-muted",
  danger:
    "bg-danger-bg text-danger-fg border border-danger-fg/20 hover:bg-danger-fg hover:text-ivory",
};

const sizeClasses: Record<ButtonSize, string> = {
  md: "min-h-12 px-5 py-2.5 text-sm font-semibold rounded-[12px]",
  lg: "min-h-14 px-6 py-3 text-base font-semibold rounded-[14px]",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      isLoading = false,
      disabled,
      leftIcon,
      children,
      type = "button",
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        className={cn(
          "inline-flex items-center justify-center gap-2 transition-colors duration-200 cursor-pointer",
          "disabled:opacity-60 disabled:cursor-not-allowed select-none",
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          leftIcon && <span className="shrink-0" aria-hidden="true">{leftIcon}</span>
        )}
        <span>{children}</span>
      </button>
    );
  }
);

Button.displayName = "Button";
