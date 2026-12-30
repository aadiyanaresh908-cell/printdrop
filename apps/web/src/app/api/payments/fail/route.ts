import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-utils";
import { markJobPaymentFailedByOrderId, verifyJobTokenAndGetOrder } from "@/lib/store";

export async function POST(request: NextRequest) {
  let body: { jobId?: string; jobToken?: string; razorpayOrderId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonError(400, "errors.generic");
  }

  if (!body.jobId || !body.jobToken || !body.razorpayOrderId) {
    return jsonError(400, "errors.generic");
  }

  const job = await verifyJobTokenAndGetOrder(body.jobId, body.jobToken);
  if (!job || job.razorpayOrderId !== body.razorpayOrderId) {
    return jsonError(403, "errors.forbidden");
  }

  await markJobPaymentFailedByOrderId(body.razorpayOrderId);
  return NextResponse.json({ ok: true });
}
