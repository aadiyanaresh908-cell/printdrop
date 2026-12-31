import { redirect } from "next/navigation";
import { OwnerRegisterForm } from "@/components/owner/register-form";
import { SupabaseSetupRequired } from "@/components/owner/supabase-setup-required";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { isSupabaseMissingInProd } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  if (isSupabaseMissingInProd()) {
    return <SupabaseSetupRequired />;
  }
  const owner = await getAuthenticatedOwner();
  if (owner) {
    redirect("/dashboard");
  }
  return <OwnerRegisterForm />;
}
