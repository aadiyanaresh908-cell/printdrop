import { redirect } from "next/navigation";
import { OwnerLoginForm } from "@/components/owner/login-form";
import { getAuthenticatedOwner } from "@/lib/owner-auth";

export default async function LoginPage() {
  const owner = await getAuthenticatedOwner();
  if (owner) {
    redirect("/dashboard");
  }
  return <OwnerLoginForm />;
}
