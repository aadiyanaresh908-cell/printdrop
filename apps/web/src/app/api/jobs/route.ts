import { PDFDocument } from "pdf-lib";
import { NextResponse, type NextRequest } from "next/server";
import {
  calculatePrice,
  createJobRequestSchema,
  detectMimeFromBytes,
  formatFileSize,
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_MB,
  MAX_PAGE_COUNT,
  parsePageRange,
  sanitizeFilename,
} from "@printdrop/shared";
import { jsonError } from "@/lib/api-utils";
import { generateOpaqueToken, sha256Hex } from "@/lib/crypto";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  getPublicRazorpayKeyId,
  getRazorpayClient,
  isRazorpayConfigured,
} from "@/lib/razorpay";
import {
  createPrintJob,
  deleteStoredFile,
  findJobByIdempotencyKey,
  findPublicShopBySlug,
  readStoredFileBytes,
} from "@/lib/store";
import { isSupabaseMissingInProd } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (isSupabaseMissingInProd()) {
    console.error("[jobs] Missing Supabase env vars in production");
    return NextResponse.json(
      { message: "The shop owner needs to finish setup before accepting prints." },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const limit = Number(process.env.RATE_LIMIT_JOBS_PER_MIN || 15);
  const rl = checkRateLimit("create-job", ip, limit);
  if (!rl.allowed) {
    return jsonError(429, "errors.rateLimited");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "errors.generic");
  }

  const parsed = createJobRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "errors.generic");
  }

  const data = parsed.data;
  const shop = await findPublicShopBySlug(data.shopSlug);
  if (!shop) {
    return jsonError(404, "customer.shopNotFoundTitle");
  }

  // Prevent duplicate jobs on double-tap or network retry
  if (data.idempotencyKey) {
    const existing = await findJobByIdempotencyKey(shop.id, data.idempotencyKey);
    if (existing) {
      return NextResponse.json(
        {
          id: existing.id,
          jobCode: existing.jobCode,
          status: existing.status,
          totalPricePaise: existing.totalPricePaise,
          paymentMethod: existing.paymentMethod,
          paymentStatus: existing.paymentStatus,
          razorpayOrderId: existing.razorpayOrderId,
          razorpayKeyId:
            existing.paymentMethod === "online" ? getPublicRazorpayKeyId() : null,
          shopName: shop.name,
          expiresAt: existing.expiresAt,
          duplicate: true,
        },
        { status: 200 }
      );
    }
  }

  // Ensure the uploaded file path belongs strictly to this shop
  if (!data.filePath.startsWith(`${shop.id}/`)) {
    return jsonError(403, "errors.forbidden");
  }

  // Read uploaded file from private storage and verify everything server-side
  const bytes = await readStoredFileBytes(data.filePath);
  if (!bytes) {
    return jsonError(400, "errors.fileMissing");
  }

  if (bytes.byteLength === 0) {
    await deleteStoredFile(data.filePath);
    return jsonError(400, "errors.corruptedFile");
  }

  if (bytes.byteLength > MAX_FILE_SIZE_BYTES) {
    await deleteStoredFile(data.filePath);
    return jsonError(400, "errors.fileTooBig", {
      size: formatFileSize(bytes.byteLength),
      maxMb: MAX_FILE_SIZE_MB,
    });
  }

  const realMime = detectMimeFromBytes(bytes);
  if (!realMime) {
    await deleteStoredFile(data.filePath);
    return jsonError(400, "errors.wrongFileType");
  }

  let pageCount = 1;
  if (realMime === "application/pdf") {
    try {
      const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: false });
      pageCount = pdfDoc.getPageCount();
    } catch (err) {
      await deleteStoredFile(data.filePath);
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      if (msg.includes("encrypt")) {
        return jsonError(400, "errors.encryptedPdf");
      }
      return jsonError(400, "errors.corruptedFile");
    }
  }

  if (pageCount < 1) {
    await deleteStoredFile(data.filePath);
    return jsonError(400, "errors.invalidPageCount");
  }

  if (pageCount > MAX_PAGE_COUNT) {
    await deleteStoredFile(data.filePath);
    return jsonError(400, "errors.tooManyPages", {
      pages: pageCount,
      maxPages: MAX_PAGE_COUNT,
    });
  }

  // Validate page range against real server-verified page count
  const rangeResult = parsePageRange(data.settings.pageRange, pageCount);
  if (!rangeResult.ok) {
    return jsonError(400, rangeResult.errorKey, rangeResult.errorParams);
  }

  // Recompute price on the server from shop config; NEVER trust browser total
  const breakdown = calculatePrice(
    {
      bwPricePaise: shop.bwPricePaise,
      colorPricePaise: shop.colorPricePaise,
      duplexDiscountPaisePerSheet: shop.duplexDiscountPaisePerSheet,
    },
    {
      selectedPageCount: rangeResult.pages.length,
      colorMode: data.settings.colorMode,
      duplex: data.settings.duplex,
      copies: data.settings.copies,
    }
  );

  if (data.expectedTotalPaise !== breakdown.totalPaise) {
    return NextResponse.json(
      {
        errorKey: "errors.priceMismatch",
        serverTotalPaise: breakdown.totalPaise,
        message: "Prices just updated. Please check the new total and tap Send again.",
      },
      { status: 409 }
    );
  }

  const wantOnline =
    data.paymentMethod === "online" &&
    shop.acceptOnlinePayment &&
    breakdown.totalPaise > 0;

  let razorpayOrderId: string | null = null;
  if (wantOnline) {
    if (!isRazorpayConfigured()) {
      return jsonError(400, "customer.paymentUnavailableError");
    }
    try {
      const razorpay = getRazorpayClient();
      const order = await razorpay.orders.create({
        amount: breakdown.totalPaise,
        currency: "INR",
        receipt: `pd_${Date.now()}`,
      });
      razorpayOrderId = order.id;
    } catch {
      return jsonError(502, "customer.paymentFailedError");
    }
  }

  const jobToken = generateOpaqueToken(24);
  const jobTokenHash = sha256Hex(jobToken);

  try {
    const created = await createPrintJob({
      shopId: shop.id,
      filePath: data.filePath,
      originalFilename: sanitizeFilename(data.originalFilename),
      mimeType: realMime,
      fileSizeBytes: bytes.byteLength,
      pageCount,
      selectedPageCount: rangeResult.pages.length,
      colorMode: data.settings.colorMode,
      duplex: data.settings.duplex,
      pageRange: rangeResult.normalized,
      copies: data.settings.copies,
      ratePerPagePaise: breakdown.ratePerPagePaise,
      subtotalPaise: breakdown.subtotalPaise,
      duplexDiscountPaise: breakdown.duplexDiscountPaise,
      totalPricePaise: breakdown.totalPaise,
      paymentMethod: wantOnline ? "online" : "counter",
      paymentStatus: "pending",
      razorpayOrderId,
      idempotencyKey: data.idempotencyKey ?? null,
      customerName: data.customerName.trim() || null,
      customerNote: data.customerNote.trim() || null,
      jobTokenHash,
    });

    // Do NOT log customerName, customerNote, or file contents
    console.info(
      `[jobs] created ${created.jobCode} (${created.id}) pages=${pageCount} pay=${wantOnline ? "online" : "counter"}`
    );

    return NextResponse.json(
      {
        id: created.id,
        jobCode: created.jobCode,
        status: created.status,
        jobToken,
        totalPricePaise: breakdown.totalPaise,
        paymentMethod: wantOnline ? "online" : "counter",
        paymentStatus: "pending",
        razorpayOrderId,
        razorpayKeyId: wantOnline ? getPublicRazorpayKeyId() : null,
        shopName: shop.name,
        expiresAt: created.expiresAt,
      },
      { status: 201 }
    );
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error("[jobs] Failed to create print job:", rawMsg);
    const lower = rawMsg.toLowerCase();
    if (
      lower.includes("relation") ||
      lower.includes("bucket") ||
      lower.includes("supabase_not_configured") ||
      lower.includes("column")
    ) {
      return NextResponse.json(
        { message: "The shop owner needs to finish setup before accepting prints." },
        { status: 503 }
      );
    }
    return jsonError(500, "errors.generic");
  }
}
