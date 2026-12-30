import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-utils";
import { getCustomerJobByIdAndToken } from "@/lib/store";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";

  if (!id || token.length < 16) {
    return jsonError(403, "errors.forbidden");
  }

  const job = await getCustomerJobByIdAndToken(id, token);
  if (!job) {
    return jsonError(404, "customer.statusPage.notFoundTitle");
  }

  return NextResponse.json(job, {
    headers: { "Cache-Control": "no-store" },
  });
}
