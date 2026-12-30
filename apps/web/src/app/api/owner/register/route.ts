import { NextResponse, type NextRequest } from "next/server";
import { registerOwnerSchema } from "@printdrop/shared";
import { jsonError } from "@/lib/api-utils";
import { createLocalOwnerCookieValue, OWNER_COOKIE_NAME } from "@/lib/owner-auth";
import { registerOwnerAndShop } from "@/lib/store";
import { getSupabaseServerAuthClient, isSupabaseConfigured } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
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
    return jsonError(400, "errors.generic");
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
      await authClient.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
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
  } catch {
    return jsonError(500, "errors.generic");
  }
}
