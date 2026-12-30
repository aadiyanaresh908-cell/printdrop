import { NextResponse, type NextRequest } from "next/server";
import { shopSettingsUpdateSchema } from "@printdrop/shared";
import { buildCustomerShopUrlInfo } from "@/lib/app-url";
import { jsonError } from "@/lib/api-utils";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import {
  getOwnerShopById,
  rotateShopAgentKey,
  updateOwnerShopSettings,
} from "@/lib/store";

function getReqOrigin(request: NextRequest): string {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || "http";
  if (host) return `${proto}://${host}`;
  return new URL(request.url).origin;
}

export async function GET(request: NextRequest) {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    return jsonError(401, "errors.unauthorized");
  }

  const shop = await getOwnerShopById(owner.shopId);
  if (!shop) {
    return jsonError(404, "customer.shopNotFoundTitle");
  }

  const urlInfo = buildCustomerShopUrlInfo(
    shop.slug,
    shop.publicBaseUrl,
    getReqOrigin(request)
  );
  return NextResponse.json(
    { ...shop, publicUrlInfo: urlInfo },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    return jsonError(401, "errors.unauthorized");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "errors.generic");
  }

  const parsed = shopSettingsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "errors.generic");
  }

  try {
    const updated = await updateOwnerShopSettings(owner.shopId, parsed.data);
    if (!updated) {
      return jsonError(404, "customer.shopNotFoundTitle");
    }
    return NextResponse.json({
      ...updated,
      publicUrlInfo: buildCustomerShopUrlInfo(
        updated.slug,
        updated.publicBaseUrl,
        getReqOrigin(request)
      ),
    });
  } catch (err) {
    if (err instanceof Error && err.message === "SLUG_TAKEN") {
      return jsonError(409, "owner.register.slugTaken");
    }
    return jsonError(500, "errors.generic");
  }
}

export async function POST() {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    return jsonError(401, "errors.unauthorized");
  }

  try {
    const rotated = await rotateShopAgentKey(owner.shopId);
    return NextResponse.json(rotated);
  } catch {
    return jsonError(500, "errors.generic");
  }
}
