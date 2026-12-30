import { NextResponse, type NextRequest } from "next/server";
import {
  agentStatusUpdateSchema,
  InvalidStatusTransitionError,
} from "@printdrop/shared";
import { requireAgent } from "@/lib/agent-auth";
import { jsonError } from "@/lib/api-utils";
import { transitionJobStatus } from "@/lib/store";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const agent = await requireAgent(request);
  if (!agent) {
    return jsonError(401, "errors.unauthorized");
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "errors.generic");
  }

  const parsed = agentStatusUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "errors.generic");
  }

  try {
    const updated = await transitionJobStatus({
      jobId: id,
      shopId: agent.shopId,
      toStatus: parsed.data.status,
      actor: "agent",
      errorMessage: parsed.data.errorMessage,
    });
    return NextResponse.json({ ok: true, id: updated.id, status: updated.status });
  } catch (err) {
    if (err instanceof InvalidStatusTransitionError) {
      return jsonError(409, "errors.invalidTransition");
    }
    if (err instanceof Error && err.message === "JOB_NOT_FOUND") {
      return jsonError(404, "customer.statusPage.notFoundTitle");
    }
    return jsonError(500, "errors.generic");
  }
}
