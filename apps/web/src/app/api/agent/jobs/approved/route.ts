import { NextResponse, type NextRequest } from "next/server";
import { requireAgent } from "@/lib/agent-auth";
import { jsonError } from "@/lib/api-utils";
import { listApprovedJobsForAgent } from "@/lib/store";

export async function GET(request: NextRequest) {
  const agent = await requireAgent(request);
  if (!agent) {
    return jsonError(401, "errors.unauthorized");
  }

  try {
    const jobs = await listApprovedJobsForAgent(agent.shopId);
    return NextResponse.json({ jobs }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError(500, "errors.generic");
  }
}
