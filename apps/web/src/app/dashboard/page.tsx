import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardView } from "@/components/owner/dashboard-view";
import { SupabaseSetupRequired } from "@/components/owner/supabase-setup-required";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { getOwnerShopById } from "@/lib/store";
import { isSupabaseMissingInProd } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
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
  if (!shop.onboardingCompleted) {
    redirect("/onboarding");
  }

  return (
    <Suspense>
      <DashboardView />
    </Suspense>
  );
}
