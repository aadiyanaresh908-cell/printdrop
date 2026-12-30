"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Printer } from "lucide-react";
import { slugifyShopName, t } from "@printdrop/shared";
import { Button, Card, Input } from "@/components/ui";

export function OwnerRegisterForm() {
  const router = useRouter();
  const [ownerName, setOwnerName] = React.useState("");
  const [shopName, setShopName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [slugEdited, setSlugEdited] = React.useState(false);
  const [slugStatus, setSlugStatus] = React.useState<
    "idle" | "checking" | "available" | "taken" | "invalid"
  >("idle");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  // Auto-generate slug from shop name until owner manually edits it
  React.useEffect(() => {
    if (!slugEdited) {
      setSlug(slugifyShopName(shopName));
    }
  }, [shopName, slugEdited]);

  // Live uniqueness check
  React.useEffect(() => {
    const cleaned = slug.trim().toLowerCase();
    if (!cleaned) {
      setSlugStatus("idle");
      return;
    }
    if (!/^[a-z0-9-]{2,64}$/.test(cleaned)) {
      setSlugStatus("invalid");
      return;
    }

    let active = true;
    setSlugStatus("checking");
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/owner/check-slug?slug=${encodeURIComponent(cleaned)}`,
          { cache: "no-store" }
        );
        const data = (await res.json()) as { available?: boolean; valid?: boolean };
        if (!active) return;
        if (!data.valid) setSlugStatus("invalid");
        else setSlugStatus(data.available ? "available" : "taken");
      } catch {
        if (active) setSlugStatus("idle");
      }
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [slug]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (slugStatus === "taken" || slugStatus === "invalid") return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/owner/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerName: ownerName.trim(),
          shopName: shopName.trim(),
          slug: slug.trim().toLowerCase(),
          phone: phone.trim(),
          email: email.trim(),
          password,
          address: address.trim(),
        }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setError(data.message || t("errors.generic"));
        setLoading(false);
        return;
      }
      router.push("/onboarding");
      router.refresh();
    } catch {
      setError(t("errors.network"));
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-4 py-10">
      <Card elevated className="w-full max-w-lg p-6 sm:p-8">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-petrol text-ivory shadow-warm-sm">
            <Printer className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-heading text-2xl font-bold text-petrol">
              {t("owner.register.title")}
            </h1>
            <p className="mt-1 text-sm text-espresso-muted">
              {t("owner.register.subtitle")}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t("owner.register.ownerNameLabel")}
              placeholder={t("owner.register.ownerNamePlaceholder")}
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              required
              autoComplete="name"
            />
            <Input
              label={t("owner.register.phoneLabel")}
              type="tel"
              placeholder={t("owner.register.phonePlaceholder")}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              autoComplete="tel"
            />
          </div>

          <Input
            label={t("owner.register.shopNameLabel")}
            placeholder={t("owner.register.shopNamePlaceholder")}
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            required
          />

          <div className="flex flex-col gap-1">
            <Input
              label={t("owner.register.slugLabel")}
              placeholder={t("owner.register.slugPlaceholder")}
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(slugifyShopName(e.target.value));
              }}
              required
              errorText={
                slugStatus === "taken"
                  ? t("owner.register.slugTaken")
                  : slugStatus === "invalid"
                    ? t("owner.register.slugInvalid")
                    : undefined
              }
              helperText={
                slugStatus === "checking"
                  ? t("owner.register.slugChecking")
                  : slugStatus === "idle" && slug
                    ? `/s/${slug}`
                    : undefined
              }
            />
            {slugStatus === "available" && (
              <p className="flex items-center gap-1 text-xs font-medium text-success-fg">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t("owner.register.slugAvailable")} (`/s/{slug}`)
              </p>
            )}
          </div>

          <Input
            label={t("owner.register.addressLabel")}
            placeholder={t("owner.register.addressPlaceholder")}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t("owner.register.emailLabel")}
              type="email"
              placeholder={t("owner.register.emailPlaceholder")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
            <Input
              label={t("owner.register.passwordLabel")}
              type="password"
              placeholder={t("owner.register.passwordPlaceholder")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete="new-password"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-danger-fg/20 bg-danger-bg px-3.5 py-2.5 text-sm text-danger-fg"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            isLoading={loading}
            disabled={slugStatus === "taken" || slugStatus === "invalid"}
            className="mt-2 w-full"
          >
            {loading ? t("owner.register.creating") : t("owner.register.submitButton")}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-espresso-muted">
          {t("owner.register.hasAccount")}{" "}
          <Link
            href="/login"
            className="font-semibold text-terracotta underline-offset-4 hover:text-terracotta-hover hover:underline"
          >
            {t("owner.register.signInLink")}
          </Link>
        </p>
      </Card>
    </main>
  );
}
