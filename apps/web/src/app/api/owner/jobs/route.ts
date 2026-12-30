import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api-utils";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { getOwnerShopById, getTodaySummary, listOwnerJobs } from "@/lib/store";

export async function GET() {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    return jsonError(401, "errors.unauthorized");
  }

  const [shop, jobs, summary] = await Promise.all([
    getOwnerShopById(owner.shopId),
    listOwnerJobs(owner.shopId),
    getTodaySummary(owner.shopId),
  ]);

  if (!shop) {
    return jsonError(404, "customer.shopNotFoundTitle");
  }

  return NextResponse.json(
    {
      shop: {
        id: shop.id,
        slug: shop.slug,
        name: shop.name,
        bwPricePaise: shop.bwPricePaise,
        colorPricePaise: shop.colorPricePaise,
        duplexDiscountPaisePerSheet: shop.duplexDiscountPaisePerSheet,
        printerName: shop.printerName,
        agentOnline: shop.agentOnline,
        agentLastSeenAt: shop.agentLastSeenAt,
      },
      jobs,
      summary,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
