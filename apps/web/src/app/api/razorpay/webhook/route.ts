import { NextResponse, type NextRequest } from "next/server";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay";
import { markJobPaidByOrderId, markJobPaymentFailedByOrderId } from "@/lib/store";

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature");

  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: {
    event?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string } };
      order?: { entity?: { id?: string } };
    };
  };

  try {
    event = JSON.parse(rawBody) as typeof event;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const eventName = event.event ?? "";
  const paymentEntity = event.payload?.payment?.entity;
  const orderId = paymentEntity?.order_id ?? event.payload?.order?.entity?.id;
  const paymentId = paymentEntity?.id ?? "";

  if (orderId && (eventName === "payment.captured" || eventName === "order.paid")) {
    await markJobPaidByOrderId(orderId, paymentId);
  } else if (orderId && eventName === "payment.failed") {
    await markJobPaymentFailedByOrderId(orderId);
  }

  return NextResponse.json({ ok: true });
}
