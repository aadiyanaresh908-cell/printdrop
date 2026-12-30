import { redirect } from "next/navigation";
import { SettingsView } from "@/components/owner/settings-view";
import { getAuthenticatedOwner } from "@/lib/owner-auth";

export default async function DashboardSettingsPage() {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    redirect("/login");
  }
  return <SettingsView />;
}
