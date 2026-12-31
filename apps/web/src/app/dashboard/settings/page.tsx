import { redirect } from "next/navigation";
import { SettingsView } from "@/components/owner/settings-view";
import { SupabaseSetupRequired } from "@/components/owner/supabase-setup-required";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { isSupabaseMissingInProd } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardSettingsPage() {
  if (isSupabaseMissingInProd()) {
    return <SupabaseSetupRequired />;
  }
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    redirect("/login");
  }
  return <SettingsView />;
}
