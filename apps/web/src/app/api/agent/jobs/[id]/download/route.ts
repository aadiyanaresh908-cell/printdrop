import { NextResponse, type NextRequest } from "next/server";
import { requireAgent } from "@/lib/agent-auth";
import { getRequestOrigin, jsonError } from "@/lib/api-utils";
import { createSignedDownload, getJobFilePathForShop } from "@/lib/store";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const agent = await requireAgent(request);
  if (!agent) {
    return jsonError(401, "errors.unauthorized");
  }

  const { id } = await context.params;
  const filePath = await getJobFilePathForShop(id, agent.shopId);
  if (!filePath) {
    return jsonError(404, "errors.fileMissing");
  }

  try {
    const url = await createSignedDownload(filePath, getRequestOrigin(request));
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError(500, "errors.generic");
  }
}
