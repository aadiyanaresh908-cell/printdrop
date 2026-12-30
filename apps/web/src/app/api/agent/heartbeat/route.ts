import { NextResponse, type NextRequest } from "next/server";
import { agentHeartbeatSchema } from "@printdrop/shared";
import { requireAgent } from "@/lib/agent-auth";
import { jsonError } from "@/lib/api-utils";
import { recordAgentHeartbeat } from "@/lib/store";

export async function POST(request: NextRequest) {
  const agent = await requireAgent(request);
  if (!agent) {
    return jsonError(401, "errors.unauthorized");
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = agentHeartbeatSchema.safeParse(body);
  await recordAgentHeartbeat(agent.shopId, {
    printerName: parsed.success ? parsed.data.printerName : "",
    agentVersion: parsed.success ? parsed.data.agentVersion : "0.1.0",
    dryRun: parsed.success ? parsed.data.dryRun : false,
  });

  return NextResponse.json({ ok: true, shopId: agent.shopId });
}
