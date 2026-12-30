import { redirect } from "next/navigation";
import { OwnerRegisterForm } from "@/components/owner/register-form";
import { getAuthenticatedOwner } from "@/lib/owner-auth";

export default async function RegisterPage() {
  const owner = await getAuthenticatedOwner();
  if (owner) {
    redirect("/dashboard");
  }
  return <OwnerRegisterForm />;
}
