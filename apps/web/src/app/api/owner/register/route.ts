import { NextResponse, type NextRequest } from "next/server";
import { registerOwnerSchema } from "@printdrop/shared";
import { jsonError } from "@/lib/api-utils";
import { createLocalOwnerCookieValue, OWNER_COOKIE_NAME } from "@/lib/owner-auth";
import { registerOwnerAndShop } from "@/lib/store";
import {
  getSupabaseServerAuthClient,
  isSupabaseConfigured,
  isSupabaseMissingInProd,
} from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (isSupabaseMissingInProd()) {
    console.error("[owner/register] Missing Supabase env vars in production");
    return NextResponse.json(
      {
        message:
          "Setup is not finished yet: Supabase environment variables are missing. Open /setup-check to see which ones to add.",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "errors.generic");
  }

  const parsed = registerOwnerSchema.safeParse(body);
  if (!parsed.success) {
    const slugIssue = parsed.error.issues.some((i) => i.path[0] === "slug");
    if (slugIssue) {
      return jsonError(400, "owner.register.slugInvalid");
    }
    const emailIssue = parsed.error.issues.some((i) => i.path[0] === "email");
    if (emailIssue) {
      return NextResponse.json(
        { message: "Please enter a valid email address." },
        { status: 400 }
      );
    }
    const passIssue = parsed.error.issues.some((i) => i.path[0] === "password");
    if (passIssue) {
      return NextResponse.json(
        { message: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { message: "Please fill in every required field and try again." },
      { status: 400 }
    );
  }

  try {
    const result = await registerOwnerAndShop(parsed.data);
    if (!result.ok) {
      return jsonError(
        409,
        result.reason === "slug_taken"
          ? "owner.register.slugTaken"
          : "owner.register.emailTaken"
      );
    }

    if (isSupabaseConfigured()) {
      const authClient = await getSupabaseServerAuthClient();
      const { error: signInErr } = await authClient.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (signInErr) {
        console.error("[owner/register] Auto sign-in error:", signInErr.message);
        if (signInErr.message.toLowerCase().includes("email not confirmed")) {
          return NextResponse.json(
            {
              message:
                "Account created, but email confirmation is turned on in Supabase. Turn off \"Confirm email\" in Supabase → Authentication → Providers → Email, then sign in.",
            },
            { status: 201 }
          );
        }
      }
      return NextResponse.json({ ok: true, slug: result.slug }, { status: 201 });
    }

    const res = NextResponse.json({ ok: true, slug: result.slug }, { status: 201 });
    res.cookies.set(
      OWNER_COOKIE_NAME,
      createLocalOwnerCookieValue(result.userId, result.shopId, result.email),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 7 * 24 * 60 * 60,
      }
    );
    return res;
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error("[owner/register] Registration failed:", rawMsg);
    const lower = rawMsg.toLowerCase();

    if (lower.includes("relation") && lower.includes("does not exist")) {
      return NextResponse.json(
        {
          message:
            "Database tables are missing. Run all SQL migrations in supabase/migrations/ inside Supabase SQL Editor (see /setup-check).",
        },
        { status: 500 }
      );
    }
    if (lower.includes("service_role") || lower.includes("invalid api key") || lower.includes("jwt")) {
      return NextResponse.json(
        {
          message:
            "Supabase rejected the server key. Check SUPABASE_SERVICE_ROLE_KEY in Netlify (see /setup-check).",
        },
        { status: 500 }
      );
    }
    if (lower.includes("column") && lower.includes("does not exist")) {
      return NextResponse.json(
        {
          message:
            "Your database schema is missing a newer column. Re-run migrations 0004 through 0007 in Supabase SQL Editor.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      {
        message:
          "Could not create your shop account right now. Open /setup-check to verify Supabase is configured properly.",
      },
      { status: 500 }
    );
  }
}
