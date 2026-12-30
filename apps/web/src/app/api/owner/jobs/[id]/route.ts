import { NextResponse, type NextRequest } from "next/server";
import {
  InvalidStatusTransitionError,
  ownerJobActionSchema,
  type JobStatus,
} from "@printdrop/shared";
import { jsonError } from "@/lib/api-utils";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { transitionJobStatus } from "@/lib/store";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    return jsonError(401, "errors.unauthorized");
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "errors.generic");
  }

  const parsed = ownerJobActionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "errors.generic");
  }

  const action = parsed.data;
  const toStatusMap: Record<typeof action.action, JobStatus> = {
    approve: "approved",
    reject: "rejected",
    retry: "approved",
    mark_done: "done",
  };

  try {
    const updated = await transitionJobStatus({
      jobId: id,
      shopId: owner.shopId,
      toStatus: toStatusMap[action.action],
      actor: "owner",
      rejectReason: action.action === "reject" ? action.reason : undefined,
    });
    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof InvalidStatusTransitionError) {
      return jsonError(409, "errors.invalidTransition");
    }
    if (err instanceof Error && err.message === "JOB_NOT_FOUND") {
      return jsonError(404, "customer.statusPage.notFoundTitle");
    }
    if (err instanceof Error && err.message === "PAYMENT_REQUIRED") {
      return jsonError(402, "customer.paymentFailedError");
    }
    return jsonError(500, "errors.generic");
  }
}
