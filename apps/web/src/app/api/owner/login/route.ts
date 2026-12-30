import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-utils";
import { createLocalOwnerCookieValue, OWNER_COOKIE_NAME } from "@/lib/owner-auth";
import { authenticateLocalOwner } from "@/lib/store";
import { getSupabaseServerAuthClient, isSupabaseConfigured } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  let body: { email?: string; password?: string };
  try {
    body = (await request.json()) as { email?: string; password?: string };
  } catch {
    return jsonError(400, "errors.generic");
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  if (!email || !password) {
    return jsonError(400, "owner.login.invalidCredentials");
  }

  if (!isSupabaseConfigured()) {
    const owner = await authenticateLocalOwner(email, password);
    if (!owner) {
      return jsonError(401, "owner.login.invalidCredentials");
    }

    const res = NextResponse.json({ ok: true, mode: "local" });
    res.cookies.set(
      OWNER_COOKIE_NAME,
      createLocalOwnerCookieValue(owner.userId, owner.shopId, owner.email),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 7 * 24 * 60 * 60,
      }
    );
    return res;
  }

  const authClient = await getSupabaseServerAuthClient();
  const { error } = await authClient.auth.signInWithPassword({ email, password });
  if (error) {
    return jsonError(401, "owner.login.invalidCredentials");
  }
  return NextResponse.json({ ok: true, mode: "supabase" });
}
