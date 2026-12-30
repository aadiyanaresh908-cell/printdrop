import { NextResponse, type NextRequest } from "next/server";
import { getRequestOrigin, jsonError } from "@/lib/api-utils";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { createSignedDownload, getJobFilePathForShop } from "@/lib/store";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    return jsonError(401, "errors.unauthorized");
  }

  const { id } = await context.params;
  const filePath = await getJobFilePathForShop(id, owner.shopId);
  if (!filePath) {
    return jsonError(404, "owner.queue.previewDeleted");
  }

  try {
    const url = await createSignedDownload(filePath, getRequestOrigin(request));
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError(500, "errors.generic");
  }
}
