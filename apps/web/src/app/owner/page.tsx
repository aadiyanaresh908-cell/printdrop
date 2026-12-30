import { redirect } from "next/navigation";

export default function OwnerIndexRedirect() {
  redirect("/dashboard");
}
