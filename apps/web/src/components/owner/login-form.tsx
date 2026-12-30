"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Printer } from "lucide-react";
import { t } from "@printdrop/shared";
import { Button, Card, Input } from "@/components/ui";

export function OwnerLoginForm() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/owner/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setError(data.message || t("owner.login.invalidCredentials"));
        setLoading(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError(t("errors.network"));
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-4 py-10">
      <Card elevated className="w-full max-w-md p-6 sm:p-8">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-petrol text-ivory shadow-warm-sm">
            <Printer className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-heading text-2xl font-bold text-petrol">
              {t("owner.login.title")}
            </h1>
            <p className="mt-1 text-sm text-espresso-muted">
              {t("owner.login.subtitle")}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input
            label={t("owner.login.emailLabel")}
            type="email"
            placeholder={t("owner.login.emailPlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
          <Input
            label={t("owner.login.passwordLabel")}
            type="password"
            placeholder={t("owner.login.passwordPlaceholder")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-danger-fg/20 bg-danger-bg px-3.5 py-2.5 text-sm text-danger-fg"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <Button type="submit" size="lg" isLoading={loading} className="mt-2 w-full">
            {loading ? t("owner.login.signingIn") : t("owner.login.submitButton")}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-espresso-muted">
          {t("owner.login.noAccount")}{" "}
          <Link
            href="/register"
            className="font-semibold text-terracotta underline-offset-4 hover:text-terracotta-hover hover:underline"
          >
            {t("owner.login.createAccountLink")}
          </Link>
        </p>
      </Card>
    </main>
  );
}
