import * as React from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  errorText?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, helperText, errorText, id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const describedBy = errorText
      ? `${inputId}-error`
      : helperText
        ? `${inputId}-helper`
        : undefined;

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-sm font-medium text-espresso"
          >
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(errorText)}
          aria-describedby={describedBy}
          className={cn(
            "min-h-12 w-full rounded-[12px] border bg-ivory px-4 py-2.5 text-base text-espresso",
            "placeholder:text-espresso-muted/70 transition-colors duration-200",
            errorText
              ? "border-danger-fg focus-visible:outline-danger-fg"
              : "border-border-warm hover:border-camel focus-visible:border-petrol",
            className
          )}
          {...props}
        />
        {errorText ? (
          <p id={`${inputId}-error`} role="alert" className="text-sm text-danger-fg">
            {errorText}
          </p>
        ) : helperText ? (
          <p id={`${inputId}-helper`} className="text-xs text-espresso-muted">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = "Input";
