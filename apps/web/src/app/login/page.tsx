import { redirect } from "next/navigation";
import { OwnerLoginForm } from "@/components/owner/login-form";
import { SupabaseSetupRequired } from "@/components/owner/supabase-setup-required";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { isSupabaseMissingInProd } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (isSupabaseMissingInProd()) {
    return <SupabaseSetupRequired />;
  }
  const owner = await getAuthenticatedOwner();
  if (owner) {
    redirect("/dashboard");
  }
  return <OwnerLoginForm />;
}
