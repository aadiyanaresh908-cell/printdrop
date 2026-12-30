import { NextResponse } from "next/server";
import { OWNER_COOKIE_NAME } from "@/lib/owner-auth";
import { getSupabaseServerAuthClient, isSupabaseConfigured } from "@/lib/supabase/server";

export async function POST() {
  if (isSupabaseConfigured()) {
    const authClient = await getSupabaseServerAuthClient();
    await authClient.auth.signOut();
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OWNER_COOKIE_NAME, "", { path: "/", maxAge: 0 });
  return res;
}
