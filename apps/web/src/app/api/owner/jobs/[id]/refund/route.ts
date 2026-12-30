import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-utils";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { getRazorpayClient, isRazorpayConfigured } from "@/lib/razorpay";
import { getJobForRefund, markJobRefunded } from "@/lib/store";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    return jsonError(401, "errors.unauthorized");
  }

  const { id } = await context.params;
  const job = await getJobForRefund(id, owner.shopId);
  if (!job) {
    return jsonError(404, "customer.statusPage.notFoundTitle");
  }

  if (
    job.paymentMethod !== "online" ||
    job.paymentStatus !== "paid" ||
    !job.razorpayPaymentId ||
    (job.status !== "rejected" && job.status !== "failed")
  ) {
    return jsonError(400, "errors.invalidTransition");
  }

  if (!isRazorpayConfigured()) {
    return jsonError(500, "customer.paymentUnavailableError");
  }

  try {
    const razorpay = getRazorpayClient();
    await razorpay.payments.refund(job.razorpayPaymentId, {
      amount: job.amountPaise,
    });
    await markJobRefunded(job.id, owner.shopId);
    return NextResponse.json({ ok: true, paymentStatus: "refunded" });
  } catch {
    return jsonError(502, "errors.generic");
  }
}
