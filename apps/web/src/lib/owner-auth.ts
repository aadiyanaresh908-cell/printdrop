import { cookies } from "next/headers";
import { safeEqualHex, signPayload } from "./crypto";
import { getSupabaseAdmin, getSupabaseServerAuthClient, isSupabaseConfigured } from "./supabase/server";

export const OWNER_COOKIE_NAME = "pd_owner_session";

export interface AuthenticatedOwner {
  userId: string;
  email: string;
  shopId: string;
}

export function createLocalOwnerCookieValue(
  userId: string,
  shopId: string,
  email: string
): string {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = JSON.stringify({ userId, shopId, email, exp });
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signPayload(`owner:${encoded}`);
  return `${encoded}.${sig}`;
}

export function verifyLocalOwnerCookieValue(
  raw: string | undefined
): AuthenticatedOwner | null {
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;
  const encoded = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = signPayload(`owner:${encoded}`);
  if (!safeEqualHex(expected, sig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { userId?: string; shopId?: string; email?: string; exp?: number };
    if (!parsed.userId || !parsed.shopId || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return {
      userId: parsed.userId,
      shopId: parsed.shopId,
      email: parsed.email ?? "",
    };
  } catch {
    return null;
  }
}

export async function getAuthenticatedOwner(): Promise<AuthenticatedOwner | null> {
  if (!isSupabaseConfigured()) {
    const store = await cookies();
    return verifyLocalOwnerCookieValue(store.get(OWNER_COOKIE_NAME)?.value);
  }

  const authClient = await getSupabaseServerAuthClient();
  const { data, error } = await authClient.auth.getUser();
  if (error || !data.user) return null;

  const admin = getSupabaseAdmin();
  const { data: shop } = await admin
    .from("shops")
    .select("id")
    .eq("owner_user_id", data.user.id)
    .maybeSingle();

  if (!shop) return null;
  return {
    userId: data.user.id,
    email: data.user.email ?? "",
    shopId: String(shop.id),
  };
}
