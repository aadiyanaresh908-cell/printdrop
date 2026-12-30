import { NextResponse, type NextRequest } from "next/server";
import { shopSlugSchema } from "@printdrop/shared";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { isShopSlugAvailable } from "@/lib/store";

export async function GET(request: NextRequest) {
  const rawSlug = new URL(request.url).searchParams.get("slug") ?? "";
  const parsed = shopSlugSchema.safeParse(rawSlug);
  if (!parsed.success) {
    return NextResponse.json({ available: false, valid: false });
  }

  const owner = await getAuthenticatedOwner();
  const available = await isShopSlugAvailable(parsed.data, owner?.shopId);
  return NextResponse.json(
    { available, valid: true, slug: parsed.data },
    { headers: { "Cache-Control": "no-store" } }
  );
}
