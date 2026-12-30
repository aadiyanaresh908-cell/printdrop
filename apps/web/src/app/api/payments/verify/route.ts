import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-utils";
import { verifyRazorpayPaymentSignature } from "@/lib/razorpay";
import {
  markJobPaidByOrderId,
  markJobPaymentFailedByOrderId,
  verifyJobTokenAndGetOrder,
} from "@/lib/store";

export async function POST(request: NextRequest) {
  let body: {
    jobId?: string;
    jobToken?: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonError(400, "errors.generic");
  }

  const { jobId, jobToken, razorpayOrderId, razorpayPaymentId, razorpaySignature } = body;
  if (!jobId || !jobToken || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return jsonError(400, "customer.paymentFailedError");
  }

  const job = await verifyJobTokenAndGetOrder(jobId, jobToken);
  if (!job || job.razorpayOrderId !== razorpayOrderId) {
    return jsonError(403, "errors.forbidden");
  }

  const valid = verifyRazorpayPaymentSignature({
    orderId: razorpayOrderId,
    paymentId: razorpayPaymentId,
    signature: razorpaySignature,
  });

  if (!valid) {
    await markJobPaymentFailedByOrderId(razorpayOrderId);
    return jsonError(400, "customer.paymentFailedError");
  }

  await markJobPaidByOrderId(razorpayOrderId, razorpayPaymentId);
  return NextResponse.json({ ok: true, paymentStatus: "paid" });
}
