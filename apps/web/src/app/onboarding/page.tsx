import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { OnboardingWizard } from "@/components/owner/onboarding-wizard";
import { SupabaseSetupRequired } from "@/components/owner/supabase-setup-required";
import { buildCustomerShopUrlInfo } from "@/lib/app-url";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { getOwnerShopById } from "@/lib/store";
import { isSupabaseMissingInProd } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  if (isSupabaseMissingInProd()) {
    return <SupabaseSetupRequired />;
  }
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    redirect("/login");
  }

  const shop = await getOwnerShopById(owner.shopId);
  if (!shop) {
    redirect("/register");
  }

  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") || "http";
  const reqOrigin = host ? `${proto}://${host}` : null;

  return (
    <OnboardingWizard
      initialShop={shop}
      urlInfo={buildCustomerShopUrlInfo(shop.slug, shop.publicBaseUrl, reqOrigin)}
    />
  );
}
