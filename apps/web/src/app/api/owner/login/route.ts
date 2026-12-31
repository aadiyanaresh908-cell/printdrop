import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-utils";
import { createLocalOwnerCookieValue, OWNER_COOKIE_NAME } from "@/lib/owner-auth";
import { authenticateLocalOwner } from "@/lib/store";
import {
  getSupabaseServerAuthClient,
  isSupabaseConfigured,
  isSupabaseMissingInProd,
} from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (isSupabaseMissingInProd()) {
    console.error("[owner/login] Missing Supabase env vars in production");
    return NextResponse.json(
      {
        message:
          "Setup is not finished yet: Supabase environment variables are missing. Open /setup-check to see which ones to add.",
      },
      { status: 503 }
    );
  }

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

  try {
    const authClient = await getSupabaseServerAuthClient();
    const { error } = await authClient.auth.signInWithPassword({ email, password });
    if (error) {
      console.error("[owner/login] Supabase signIn error:", error.message);
      const lower = error.message.toLowerCase();
      if (lower.includes("email not confirmed")) {
        return NextResponse.json(
          {
            message:
              "Your email is not confirmed yet. In Supabase → Authentication → Providers → Email, turn off \"Confirm email\" (or click the confirmation link in your inbox).",
          },
          { status: 401 }
        );
      }
      return jsonError(401, "owner.login.invalidCredentials");
    }
    return NextResponse.json({ ok: true, mode: "supabase" });
  } catch (err) {
    console.error("[owner/login] Unexpected error:", err);
    return NextResponse.json(
      {
        message:
          "Could not reach Supabase Auth right now. Open /setup-check to verify your site configuration.",
      },
      { status: 500 }
    );
  }
}
